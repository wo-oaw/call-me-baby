package com.callmebaby.conversation;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.callroom.service.CallRoomRedisService;
import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class ConversationSuggestionControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private ChildRepository childRepository;

    @Autowired
    private CallRoomRepository callRoomRepository;

    @Autowired
    private ConversationSuggestionService suggestionService;

    @Autowired
    private ConversationSuggestionEventBroker eventBroker;

    @MockitoBean
    private CallRoomRedisService redisService;

    @MockitoBean
    private AiTopicClient aiTopicClient;

    private final AtomicReference<String> storedPayload = new AtomicReference<>();

    @BeforeEach
    void setUpRedisStorage() {
        storedPayload.set(null);
        when(redisService.findSuggestions(org.mockito.ArgumentMatchers.anyInt()))
                .thenAnswer(invocation -> Optional.ofNullable(storedPayload.get()));
        doAnswer(invocation -> {
            storedPayload.set(invocation.getArgument(1));
            return null;
        }).when(redisService).saveSuggestions(org.mockito.ArgumentMatchers.anyInt(), anyString());
    }

    @Test
    void storesEligibleTopicOnceAndLetsOwnerSelectIt() throws Exception {
        TestCall testCall = saveCall("Suggestion Owner");
        AiTopicClient.AnalyzeEventResult analysis = analysis("stt-001");

        suggestionService.saveTopicConfirmations(testCall.callRoom().getId(), testCall.child().getId(), analysis);
        suggestionService.saveTopicConfirmations(testCall.callRoom().getId(), testCall.child().getId(), analysis);

        String response = mockMvc.perform(get(
                                "/api/call-rooms/{callRoomId}/conversation-suggestions",
                                testCall.callRoom().getId()
                        )
                        .with(jwt().jwt(token -> token.subject(testCall.parent().getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].suggestionType").value("TOPIC_CONFIRMATION"))
                .andExpect(jsonPath("$.data.items[0].topicKey").value("DINOSAURS"))
                .andExpect(jsonPath("$.data.items[0].status").value("AVAILABLE"))
                .andReturn()
                .getResponse()
                .getContentAsString();

        String suggestionId = tools.jackson.databind.json.JsonMapper.builder().build()
                .readTree(response)
                .get("data")
                .get("items")
                .get(0)
                .get("suggestionId")
                .asText();

        mockMvc.perform(post(
                                "/api/call-rooms/{callRoomId}/conversation-suggestions/{suggestionId}/exposure",
                                testCall.callRoom().getId(),
                                suggestionId
                        )
                        .with(jwt().jwt(token -> token.subject(testCall.parent().getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk());
        verify(aiTopicClient).markPromptExposed(
                eq(testCall.callRoom().getId()),
                org.mockito.ArgumentMatchers.argThat(prompt ->
                        prompt.promptId().equals(suggestionId)
                                && prompt.sourceEventId().equals("stt-001"))
        );

        mockMvc.perform(patch(
                                "/api/call-rooms/{callRoomId}/conversation-suggestions/{suggestionId}",
                                testCall.callRoom().getId(),
                                suggestionId
                        )
                        .with(jwt().jwt(token -> token.subject(testCall.parent().getId().toString())))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"SELECTED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SELECTED"))
                .andExpect(jsonPath("$.data.selectedAt").isNotEmpty());
        verify(aiTopicClient).recordDecision(
                eq(testCall.callRoom().getId()),
                org.mockito.ArgumentMatchers.argThat(decision ->
                        decision.promptId().equals(suggestionId)
                                && decision.decision() == AiTopicClient.RealtimeDecision.CONTINUE)
        );

        mockMvc.perform(get(
                                "/api/call-rooms/{callRoomId}/conversation-suggestions",
                                testCall.callRoom().getId()
                        )
                        .with(jwt().jwt(token -> token.subject(testCall.parent().getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(0));

        mockMvc.perform(get(
                                "/api/call-rooms/{callRoomId}/used-suggestions",
                                testCall.callRoom().getId()
                        )
                        .with(jwt().jwt(token -> token.subject(testCall.parent().getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(0));
    }

    @Test
    void rejectsParentWhoDoesNotOwnCallRoom() throws Exception {
        TestCall ownerCall = saveCall("Suggestion Real Owner");
        Parent requester = parentRepository.save(Parent.create("Suggestion Requester"));
        suggestionService.saveTopicConfirmations(
                ownerCall.callRoom().getId(),
                ownerCall.child().getId(),
                analysis("stt-forbidden")
        );

        mockMvc.perform(get(
                                "/api/call-rooms/{callRoomId}/conversation-suggestions",
                                ownerCall.callRoom().getId()
                        )
                        .with(jwt().jwt(token -> token.subject(requester.getId().toString()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void rejectsAvailableAsRequestedStatus() throws Exception {
        TestCall testCall = saveCall("Suggestion Invalid Status");

        mockMvc.perform(patch(
                                "/api/call-rooms/{callRoomId}/conversation-suggestions/{suggestionId}",
                                testCall.callRoom().getId(),
                                "sug_unknown"
                        )
                        .with(jwt().jwt(token -> token.subject(testCall.parent().getId().toString())))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"AVAILABLE\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void startsSseOnlyForCallRoomOwner() throws Exception {
        TestCall testCall = saveCall("Suggestion SSE");

        MvcResult result = mockMvc.perform(get(
                                "/api/call-rooms/{callRoomId}/events",
                                testCall.callRoom().getId()
                        )
                        .accept(MediaType.TEXT_EVENT_STREAM)
                        .with(jwt().jwt(token -> token.subject(testCall.parent().getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(request().asyncStarted())
                .andReturn();

        eventBroker.publish(testCall.callRoom().getId(), new ConversationSuggestionService.SuggestionResponse(
                "sug_sse001",
                ConversationSuggestionService.SuggestionType.TOPIC_CONFIRMATION,
                "공룡 이야기를 더 이어가 볼까요?",
                "DINOSAURS",
                ConversationSuggestionService.SuggestionStatus.AVAILABLE,
                java.time.Instant.parse("2026-07-30T00:00:00Z"),
                null
        ));

        org.assertj.core.api.Assertions.assertThat(result.getResponse().getContentAsString())
                .contains("event:CONVERSATION_SUGGESTION_CREATED")
                .contains("\"suggestionId\":\"sug_sse001\"");

        result.getRequest().getAsyncContext().complete();
    }

    @Test
    void rejectsDecisionBeforeSuggestionExposure() throws Exception {
        TestCall testCall = saveCall("Suggestion Not Exposed");
        ConversationSuggestionService.SuggestionResponse suggestion = suggestionService
                .saveTopicConfirmations(
                        testCall.callRoom().getId(),
                        testCall.child().getId(),
                        analysis("stt-not-exposed")
                )
                .getFirst();

        mockMvc.perform(patch(
                                "/api/call-rooms/{callRoomId}/conversation-suggestions/{suggestionId}",
                                testCall.callRoom().getId(),
                                suggestion.suggestionId()
                        )
                        .with(jwt().jwt(token -> token.subject(testCall.parent().getId().toString())))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"HIDDEN\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_STATUS_TRANSITION"));
    }

    private AiTopicClient.AnalyzeEventResult analysis(String eventId) {
        return new AiTopicClient.AnalyzeEventResult(
                false,
                eventId,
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
        );
    }

    private TestCall saveCall(String name) {
        Parent parent = parentRepository.save(Parent.create(name + " Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                name + " Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        return new TestCall(parent, child, callRoomRepository.save(CallRoom.create(child)));
    }

    private record TestCall(Parent parent, Child child, CallRoom callRoom) {
    }
}
