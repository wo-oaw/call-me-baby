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
import static org.hamcrest.Matchers.startsWith;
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
                                  "promptText": "공룡 이야기를 더 이어가 볼까요?",
                                  "matchTypes": ["STRONG_DIRECT"],
                                  "preference": "POSITIVE",
                                  "relationToActive": "NEW_UNRELATED",
                                  "evidence": {
                                    "text": "티라노사우루스가 제일 좋아",
                                    "semanticSimilarity": 0.91,
                                    "matchedAliases": ["티라노사우루스"],
                                    "accumulatedUtteranceCount": 1
                                  }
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
            assertThat(topic.matchTypes()).containsExactly("STRONG_DIRECT");
            assertThat(topic.preference()).isEqualTo("POSITIVE");
            assertThat(topic.evidence().text()).isEqualTo("티라노사우루스가 제일 좋아");
            assertThat(topic.evidence().semanticSimilarity()).isEqualByComparingTo("0.91");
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

    @Test
    void readsTopicSessionSnapshot() {
        server.expect(once(), requestTo("http://ai.test/internal/ai/topic-sessions/15?childId=7"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("""
                        {
                          "success": true,
                          "data": {
                            "schemaVersion": "1.0",
                            "callRoomId": 15,
                            "childId": 7,
                            "topics": [
                              {
                                "topicKey": "DINOSAURS",
                                "topicName": "공룡",
                                "realtimeDecisionCounts": {"CONTINUE": 1, "SKIP": 0, "NONE": 0},
                                "evidenceUtteranceIndexes": [1, 3]
                              },
                              {
                                "topicKey": "SPACE",
                                "topicName": "우주",
                                "realtimeDecisionCounts": {"CONTINUE": 0, "SKIP": 1, "NONE": 0},
                                "evidenceUtteranceIndexes": [2]
                              }
                            ]
                          },
                          "error": null
                        }
                        """, MediaType.APPLICATION_JSON));

        AiTopicClient.TopicSessionSnapshot snapshot = client.getSnapshot(15, 7);

        assertThat(snapshot.callRoomId()).isEqualTo(15);
        assertThat(snapshot.childId()).isEqualTo(7);
        assertThat(snapshot.topics()).hasSize(2);
        assertThat(snapshot.topics().getFirst()).satisfies(topic -> {
            assertThat(topic.topicKey()).isEqualTo("DINOSAURS");
            assertThat(topic.realtimeDecisionCounts()).containsEntry("CONTINUE", 1);
            assertThat(topic.evidenceUtteranceIndexes()).containsExactly(1, 3);
        });
        server.verify();
    }

    @Test
    void requestsQuestionsAndValidatesAiResponse() {
        server.expect(once(), requestTo("http://ai.test/internal/ai/topic-sessions/15/questions"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().string(containsString("\"promptId\":\"sug_001\"")))
                .andExpect(content().string(containsString("\"questionSetId\":\"qset_001\"")))
                .andExpect(content().string(containsString("\"count\":2")))
                .andRespond(withSuccess("""
                        {
                          "success": true,
                          "data": {
                            "schemaVersion": "1.0",
                            "duplicateQuestionSet": false,
                            "callRoomId": 15,
                            "childId": 7,
                            "questionSetId": "qset_001",
                            "promptId": "sug_001",
                            "topicKey": "DINOSAURS",
                            "requestedCount": 2,
                            "generatedAt": "2026-07-30T12:00:00Z",
                            "mode": "TEMPLATE_ONLY",
                            "generator": "TEMPLATE",
                            "version": "1.0.0",
                            "questions": [
                              {
                                "questionId": "qset_001:1",
                                "templateId": "nature_observe",
                                "purpose": "OBSERVE",
                                "text": "공룡을 가까이에서 본다면 무엇부터 보고 싶어?"
                              },
                              {
                                "questionId": "qset_001:2",
                                "templateId": "common_curiosity",
                                "purpose": "CURIOSITY",
                                "text": "공룡에 대해 가장 궁금한 건 뭐야?"
                              }
                            ],
                            "evidence": {
                              "utterance": "공룡이 좋아",
                              "usedForGeneration": false,
                              "relationToActive": "NEW_UNRELATED",
                              "relatedActiveInterest": null
                            },
                            "safety": {
                              "passed": true,
                              "checks": ["LENGTH", "BANNED_PHRASE"]
                            }
                          },
                          "error": null
                        }
                        """, MediaType.APPLICATION_JSON));

        AiTopicClient.QuestionGenerationResult result = client.generateQuestions(
                15,
                new AiTopicClient.QuestionGenerationRequest(7, "sug_001", "qset_001", 2)
        );

        assertThat(result.questionSetId()).isEqualTo("qset_001");
        assertThat(result.topicKey()).isEqualTo("DINOSAURS");
        assertThat(result.version()).isEqualTo("1.0.0");
        assertThat(result.questions()).hasSize(2);
        assertThat(result.questions().getFirst().questionId()).isEqualTo("qset_001:1");
        assertThat(result.safety().passed()).isTrue();
        server.verify();
    }

    @Test
    void rejectsQuestionResponseWithMismatchedId() {
        server.expect(once(), requestTo("http://ai.test/internal/ai/topic-sessions/15/questions"))
                .andRespond(withSuccess("""
                        {
                          "success": true,
                          "data": {
                            "duplicateQuestionSet": false,
                            "callRoomId": 15,
                            "childId": 7,
                            "questionSetId": "another-id",
                            "promptId": "sug_001",
                            "topicKey": "DINOSAURS",
                            "requestedCount": 2,
                            "generatedAt": "2026-07-30T12:00:00Z",
                            "mode": "TEMPLATE_ONLY",
                            "generator": "TEMPLATE",
                            "version": "1.0.0",
                            "questions": [],
                            "safety": {"passed": true, "checks": []}
                          },
                          "error": null
                        }
                        """, MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> client.generateQuestions(
                15,
                new AiTopicClient.QuestionGenerationRequest(7, "sug_001", "qset_001", 2)
        ))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).errorCode())
                        .isEqualTo(ErrorCode.AI_SERVICE_UNAVAILABLE));
        server.verify();
    }

    @Test
    void requestsPostCallInterestCandidatesWithTraceId() {
        server.expect(once(), requestTo(
                        "http://ai.test/internal/ai/topic-sessions/15/interest-candidates"
                ))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(AiTopicClient.REQUEST_ID_HEADER, startsWith("be-")))
                .andExpect(content().string(containsString("\"childId\":7")))
                .andRespond(withSuccess("""
                        {
                          "success": true,
                          "data": {
                            "schemaVersion": "1.0",
                            "policyVersion": "post-call-interest-v2",
                            "scoreVersion": "post-call-interest-score-v2",
                            "callRoomId": 15,
                            "childId": 7,
                            "evaluatedTopicCount": 2,
                            "candidateCount": 1,
                            "excludedTopicCount": 1,
                            "exclusionReasonCounts": {"SAME_AS_ACTIVE": 1},
                            "candidates": [
                              {
                                "topicKey": "DINOSAURS",
                                "catalogInterestName": "공룡",
                                "categoryName": "생명·자연·과학",
                                "score": 0.9,
                                "scoreVersion": "post-call-interest-score-v2",
                                "rank": 1,
                                "eligibleReasons": ["PARENT_CONTINUE"],
                                "evidence": []
                              }
                            ],
                            "excludedTopics": [
                              {
                                "topicKey": "PETS",
                                "catalogInterestName": "반려동물",
                                "reason": "SAME_AS_ACTIVE"
                              }
                            ]
                          },
                          "error": null
                        }
                        """, MediaType.APPLICATION_JSON));

        AiTopicClient.PostCallInterestCandidatesResult result =
                client.summarizeInterestCandidates(
                        15,
                        new AiTopicClient.PostCallInterestCandidatesRequest(7)
                );

        assertThat(result.requestId()).startsWith("be-");
        assertThat(result.candidateCount()).isEqualTo(1);
        assertThat(result.candidates()).singleElement().satisfies(candidate -> {
            assertThat(candidate.topicKey()).isEqualTo("DINOSAURS");
            assertThat(candidate.catalogInterestName()).isEqualTo("공룡");
            assertThat(candidate.score()).isEqualByComparingTo("0.9");
        });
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
