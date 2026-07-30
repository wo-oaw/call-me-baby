package com.callmebaby.conversation;

import java.util.List;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.ExpectedCount.once;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class AiTopicClientTest {
    private MockRestServiceServer server;
    private AiTopicClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder()
                .baseUrl("http://ai.test")
                .defaultHeader(AiTopicClient.INTERNAL_API_KEY_HEADER, "ai-key");
        server = MockRestServiceServer.bindTo(builder).build();
        client = new AiTopicClient(builder.build());
    }

    @Test
    void sendsInternalContractAndReadsTopicCandidates() {
        server.expect(once(), requestTo("http://ai.test/internal/ai/topic-sessions/events"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(AiTopicClient.INTERNAL_API_KEY_HEADER, "ai-key"))
                .andExpect(content().string(containsString("\"eventId\":\"stt-001\"")))
                .andExpect(content().string(containsString("\"activeInterests\"")))
                .andRespond(withSuccess("""
                        {
                          "success": true,
                          "data": {
                            "schemaVersion": "1.0",
                            "duplicateEvent": false,
                            "analysis": {
                              "eventId": "stt-001",
                              "analysisPolicy": {},
                              "topics": [
                                {
                                  "topicKey": "DINOSAURS",
                                  "topicName": "공룡",
                                  "catalogInterestKey": "DINOSAURS",
                                  "realtimePromptEligible": true,
                                  "realtimeEligibilityReason": "SUPPORTED_TOPIC",
                                  "promptText": "공룡 이야기를 더 이어가 볼까요?"
                                }
                              ]
                            },
                            "session": {}
                          },
                          "error": null
                        }
                        """, MediaType.APPLICATION_JSON));

        AiTopicClient.AnalyzeEventResult result = client.analyze(request());

        assertThat(result.duplicateEvent()).isFalse();
        assertThat(result.eventId()).isEqualTo("stt-001");
        assertThat(result.topics()).singleElement().satisfies(topic -> {
            assertThat(topic.topicKey()).isEqualTo("DINOSAURS");
            assertThat(topic.realtimePromptEligible()).isTrue();
        });
        server.verify();
    }

    @Test
    void mapsAiHttpFailureToServiceUnavailable() {
        server.expect(requestTo("http://ai.test/internal/ai/topic-sessions/events"))
                .andRespond(withServerError());

        assertThatThrownBy(() -> client.analyze(request()))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).errorCode())
                        .isEqualTo(ErrorCode.AI_SERVICE_UNAVAILABLE));
        server.verify();
    }

    @Test
    void recordsPromptExposure() {
        server.expect(once(), requestTo("http://ai.test/internal/ai/topic-sessions/15/prompts"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().string(containsString("\"promptId\":\"sug_001\"")))
                .andExpect(content().string(containsString("\"sourceEventId\":\"stt-001\"")))
                .andRespond(withSuccess(successActionResponse(), MediaType.APPLICATION_JSON));

        client.markPromptExposed(15, new AiTopicClient.PromptExposedRequest(
                7,
                "sug_001",
                "DINOSAURS",
                "stt-001"
        ));

        server.verify();
    }

    @Test
    void recordsParentDecision() {
        server.expect(once(), requestTo("http://ai.test/internal/ai/topic-sessions/15/decisions"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().string(containsString("\"decisionId\":\"dec_001\"")))
                .andExpect(content().string(containsString("\"decision\":\"CONTINUE\"")))
                .andRespond(withSuccess(successActionResponse(), MediaType.APPLICATION_JSON));

        client.recordDecision(15, new AiTopicClient.ParentDecisionRequest(
                7,
                "sug_001",
                "dec_001",
                AiTopicClient.RealtimeDecision.CONTINUE
        ));

        server.verify();
    }

    private String successActionResponse() {
        return """
                {
                  "success": true,
                  "data": {"schemaVersion": "1.0"},
                  "error": null
                }
                """;
    }

    private AiTopicClient.AnalyzeEventRequest request() {
        return new AiTopicClient.AnalyzeEventRequest(
                new AiTopicClient.FinalChildSttEvent(
                        "1.0",
                        "stt-001",
                        15,
                        7,
                        1,
                        "CHILD",
                        true,
                        "나는 공룡이 좋아"
                ),
                List.of(new AiTopicClient.ActiveInterest(11, null, "동물", "자연"))
        );
    }
}
