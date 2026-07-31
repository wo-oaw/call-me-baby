package com.callmebaby.conversation;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.interest.entity.ChildInterest;
import com.callmebaby.interest.entity.ChildInterestSource;
import com.callmebaby.interest.entity.ChildInterestStatus;
import com.callmebaby.interest.entity.Interest;
import com.callmebaby.interest.repository.ChildInterestRepository;
import com.callmebaby.interest.repository.InterestRepository;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class RealtimeTopicEventControllerTest {
    private static final String API_KEY = "dev-realtime-agent-key";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private ChildRepository childRepository;

    @Autowired
    private CallRoomRepository callRoomRepository;

    @Autowired
    private InterestRepository interestRepository;

    @Autowired
    private ChildInterestRepository childInterestRepository;

    @MockitoBean
    private AiTopicClient aiTopicClient;

    @MockitoBean
    private ConversationSuggestionService suggestionService;

    @MockitoBean
    private ConversationSuggestionEventBroker eventBroker;

    @MockitoBean
    private CallTranscriptStore transcriptStore;

    @BeforeEach
    void setUpTranscriptStore() {
        when(transcriptStore.save(any(), any()))
                .thenReturn(new CallTranscriptStore.SaveResult(false, 1));
    }

    @Test
    void forwardsFinalChildSttWithOnlyActiveInterests() throws Exception {
        Child child = saveChild("Topic Bridge Child");
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        Interest active = interestRepository.save(Interest.create("동물", "자연", true));
        Interest pending = interestRepository.save(Interest.create("우주", "과학", true));
        childInterestRepository.save(ChildInterest.create(
                child,
                active,
                ChildInterestSource.DEFAULT,
                ChildInterestStatus.ACTIVE
        ));
        childInterestRepository.save(ChildInterest.create(
                child,
                pending,
                ChildInterestSource.AI,
                ChildInterestStatus.PENDING
        ));

        when(aiTopicClient.analyze(any())).thenReturn(new AiTopicClient.AnalyzeEventResult(
                false,
                "stt-001",
                List.of(
                        new AiTopicClient.TopicCandidate(
                                "DINOSAURS",
                                "공룡",
                                true,
                                "SUPPORTED_TOPIC",
                                "공룡 이야기를 더 이어가 볼까요?"
                        ),
                        new AiTopicClient.TopicCandidate(
                                "SPACE",
                                "우주",
                                false,
                                "TOPIC_COOLDOWN",
                                null
                        )
                )
        ));
        when(suggestionService.saveTopicConfirmations(
                org.mockito.ArgumentMatchers.eq(callRoom.getId()),
                org.mockito.ArgumentMatchers.eq(child.getId()),
                any()
        )).thenReturn(List.of(new ConversationSuggestionService.SuggestionResponse(
                "sug_001",
                ConversationSuggestionService.SuggestionType.TOPIC_CONFIRMATION,
                "공룡 이야기를 더 이어가 볼까요?",
                "DINOSAURS",
                ConversationSuggestionService.SuggestionStatus.AVAILABLE,
                Instant.parse("2026-07-30T00:00:00Z"),
                null
        )));

        mockMvc.perform(post("/internal/call-rooms/{callRoomId}/stt-events", callRoom.getId())
                        .header(AiTopicClient.INTERNAL_API_KEY_HEADER, API_KEY)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody(child.getId(), "stt-001")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.callRoomId").value(callRoom.getId()))
                .andExpect(jsonPath("$.data.eventId").value("stt-001"))
                .andExpect(jsonPath("$.data.eligibleTopics.length()").value(1))
                .andExpect(jsonPath("$.data.eligibleTopics[0].topicKey").value("DINOSAURS"));

        ArgumentCaptor<AiTopicClient.AnalyzeEventRequest> captor =
                ArgumentCaptor.forClass(AiTopicClient.AnalyzeEventRequest.class);
        verify(aiTopicClient).analyze(captor.capture());
        verify(suggestionService).saveTopicConfirmations(
                org.mockito.ArgumentMatchers.eq(callRoom.getId()),
                org.mockito.ArgumentMatchers.eq(child.getId()),
                any()
        );
        verify(eventBroker).publish(
                org.mockito.ArgumentMatchers.eq(callRoom.getId()),
                org.mockito.ArgumentMatchers.argThat(suggestion -> suggestion.suggestionId().equals("sug_001"))
        );
        AiTopicClient.AnalyzeEventRequest forwarded = captor.getValue();
        assertThat(forwarded.event().callRoomId()).isEqualTo(callRoom.getId());
        assertThat(forwarded.event().childId()).isEqualTo(child.getId());
        assertThat(forwarded.activeInterests()).hasSize(1);
        assertThat(forwarded.activeInterests().getFirst().name()).isEqualTo("동물");
    }

    @Test
    void rejectsInvalidAgentApiKeyBeforeReadingCallRoom() throws Exception {
        mockMvc.perform(post("/internal/call-rooms/{callRoomId}/stt-events", 999)
                        .header(AiTopicClient.INTERNAL_API_KEY_HEADER, "wrong-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody(999, "stt-invalid-key")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("INVALID_INTERNAL_API_KEY"));

        verifyNoInteractions(aiTopicClient);
    }

    @Test
    void rejectsChildThatDoesNotBelongToCallRoom() throws Exception {
        Child roomChild = saveChild("Room Child");
        Child otherChild = saveChild("Other Child");
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(roomChild));

        mockMvc.perform(post("/internal/call-rooms/{callRoomId}/stt-events", callRoom.getId())
                        .header(AiTopicClient.INTERNAL_API_KEY_HEADER, API_KEY)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody(otherChild.getId(), "stt-wrong-child")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));

        verifyNoInteractions(aiTopicClient);
    }

    @Test
    void rejectsSttForEndedCallRoom() throws Exception {
        Child child = saveChild("Ended Call Child");
        CallRoom callRoom = CallRoom.create(child);
        callRoom.end(Instant.parse("2026-07-30T00:00:00Z"));
        callRoomRepository.save(callRoom);

        mockMvc.perform(post("/internal/call-rooms/{callRoomId}/stt-events", callRoom.getId())
                        .header(AiTopicClient.INTERNAL_API_KEY_HEADER, API_KEY)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody(child.getId(), "stt-ended")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_STATUS_TRANSITION"));

        verifyNoInteractions(aiTopicClient);
    }

    @Test
    void returnsServiceUnavailableWhenAiCallFails() throws Exception {
        Child child = saveChild("AI Failure Child");
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        when(aiTopicClient.analyze(any()))
                .thenThrow(new BusinessException(ErrorCode.AI_SERVICE_UNAVAILABLE));

        mockMvc.perform(post("/internal/call-rooms/{callRoomId}/stt-events", callRoom.getId())
                        .header(AiTopicClient.INTERNAL_API_KEY_HEADER, API_KEY)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody(child.getId(), "stt-ai-failure")))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error.code").value("AI_SERVICE_UNAVAILABLE"));
    }

    @Test
    void storesParentSttWithoutTopicAnalysis() throws Exception {
        Child child = saveChild("Parent STT Child");
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));

        mockMvc.perform(post("/internal/call-rooms/{callRoomId}/stt-events", callRoom.getId())
                        .header(AiTopicClient.INTERNAL_API_KEY_HEADER, API_KEY)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody(child.getId(), "stt-parent", "PARENT")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.eventId").value("stt-parent"))
                .andExpect(jsonPath("$.data.eligibleTopics.length()").value(0));

        verify(transcriptStore).save(
                org.mockito.ArgumentMatchers.eq(callRoom.getId()),
                org.mockito.ArgumentMatchers.argThat(utterance ->
                        utterance.speaker() == CallTranscriptStore.Speaker.PARENT)
        );
        verifyNoInteractions(aiTopicClient);
    }

    private Child saveChild(String name) {
        Parent parent = parentRepository.save(Parent.create(name + " Parent"));
        return childRepository.save(Child.create(
                parent,
                name,
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
    }

    private String requestBody(Integer childId, String eventId) {
        return requestBody(childId, eventId, "CHILD");
    }

    private String requestBody(Integer childId, String eventId, String speaker) {
        return """
                {
                  "schemaVersion": "1.0",
                  "eventId": "%s",
                  "childId": %d,
                  "utteranceIndex": 1,
                  "speaker": "%s",
                  "isFinal": true,
                  "text": "나는 공룡이 좋아"
                }
                """.formatted(eventId, childId, speaker);
    }
}
