package com.callmebaby.diary.service;

import java.time.LocalDate;
import java.util.List;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.child.entity.Child;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.conversation.AiTopicClient;
import com.callmebaby.conversation.CallTranscriptStore;
import com.callmebaby.diary.entity.Diary;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.ExpectedCount.once;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class DiaryAiClientTest {
    private MockRestServiceServer server;
    private CallTranscriptStore transcriptStore;
    private AiTopicClient aiTopicClient;
    private DiaryAiClient client;
    private Diary diary;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder()
                .baseUrl("http://diary-ai.test")
                .defaultHeader(DiaryAiClient.INTERNAL_API_KEY_HEADER, "a".repeat(32));
        server = MockRestServiceServer.bindTo(builder).build();
        transcriptStore = mock(CallTranscriptStore.class);
        aiTopicClient = mock(AiTopicClient.class);
        client = new DiaryAiClient(builder.build(), transcriptStore, aiTopicClient);

        Child child = mock(Child.class);
        when(child.getId()).thenReturn(7);
        when(child.getBirthDate()).thenReturn(LocalDate.of(2020, 1, 1));
        CallRoom callRoom = mock(CallRoom.class);
        when(callRoom.getId()).thenReturn(15);
        when(callRoom.getChild()).thenReturn(child);
        diary = mock(Diary.class);
        when(diary.getCallRoom()).thenReturn(callRoom);
        when(diary.getDiaryDate()).thenReturn(LocalDate.of(2026, 7, 31));
        when(diary.getMemoContent()).thenReturn("빨간 공룡을 특히 좋아했다.");
    }

    @Test
    void sendsTranscriptSelectedTopicsAndMemo() {
        when(transcriptStore.findAll(15)).thenReturn(List.of(
                new CallTranscriptStore.Utterance(
                        "event-1",
                        1,
                        CallTranscriptStore.Speaker.CHILD,
                        "공룡을 그렸어"
                ),
                new CallTranscriptStore.Utterance(
                        "event-2",
                        2,
                        CallTranscriptStore.Speaker.PARENT,
                        "빨간색으로 그렸구나"
                )
        ));
        when(aiTopicClient.getSelectedTopics(15, 7)).thenReturn(List.of(
                new AiTopicClient.SelectedTopic("DINOSAURS", "공룡", List.of(1))
        ));
        server.expect(once(), requestTo("http://diary-ai.test/internal/ai/diaries/generate"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(DiaryAiClient.INTERNAL_API_KEY_HEADER, "a".repeat(32)))
                .andExpect(content().string(containsString("\"requestId\":\"diary-15\"")))
                .andExpect(content().string(containsString("\"speaker\":\"PARENT\"")))
                .andExpect(content().string(containsString("\"topicKey\":\"DINOSAURS\"")))
                .andExpect(content().string(containsString("\"parentMemo\":\"빨간 공룡을 특히 좋아했다.\"")))
                .andRespond(withSuccess("""
                        {
                          "success": true,
                          "data": {
                            "requestId": "diary-15",
                            "body": "오늘 빨간 공룡을 그렸다.",
                            "characterCount": 14
                          },
                          "error": null
                        }
                        """, MediaType.APPLICATION_JSON));

        DiaryGenerationResult result = client.generate(diary);

        assertThat(result.body()).isEqualTo("오늘 빨간 공룡을 그렸다.");
        server.verify();
    }

    @Test
    void rejectsEmptyTranscriptBeforeAiCall() {
        when(transcriptStore.findAll(15)).thenReturn(List.of());

        assertThatThrownBy(() -> client.generate(diary))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).errorCode())
                        .isEqualTo(ErrorCode.INVALID_REQUEST));
    }
}
