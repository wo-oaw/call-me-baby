package com.callmebaby.conversation;

import java.io.IOException;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** 통화방별 부모 SSE 연결과 제안 이벤트 전송 */
@Component
public class ConversationSuggestionEventBroker {
    public static final String SUGGESTION_CREATED_EVENT = "CONVERSATION_SUGGESTION_CREATED";
    private static final long SSE_TIMEOUT_MILLIS = 30L * 60L * 1000L;

    private final CallRoomRepository callRoomRepository;
    private final ConcurrentHashMap<Integer, Set<SseEmitter>> emittersByCallRoom = new ConcurrentHashMap<>();

    public ConversationSuggestionEventBroker(CallRoomRepository callRoomRepository) {
        this.callRoomRepository = callRoomRepository;
    }

    public SseEmitter subscribe(Integer parentId, Integer callRoomId) {
        callRoomRepository.findByIdAndChild_Parent_Id(callRoomId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));

        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MILLIS);
        Set<SseEmitter> roomEmitters = emittersByCallRoom.computeIfAbsent(
                callRoomId,
                ignored -> ConcurrentHashMap.newKeySet()
        );
        roomEmitters.add(emitter);
        emitter.onCompletion(() -> remove(callRoomId, emitter));
        emitter.onTimeout(() -> remove(callRoomId, emitter));
        emitter.onError(error -> remove(callRoomId, emitter));
        return emitter;
    }

    public void publish(
            Integer callRoomId,
            ConversationSuggestionService.SuggestionResponse suggestion
    ) {
        Set<SseEmitter> roomEmitters = emittersByCallRoom.get(callRoomId);
        if (roomEmitters == null || roomEmitters.isEmpty()) {
            return;
        }

        SuggestionCreatedEvent payload = new SuggestionCreatedEvent(
                callRoomId,
                suggestion.suggestionId(),
                suggestion.suggestionType(),
                suggestion.question(),
                suggestion.topicKey(),
                suggestion.topicName(),
                suggestion.matchType(),
                suggestion.semanticSimilarity(),
                suggestion.priority(),
                suggestion.evidenceText(),
                suggestion.createdAt(),
                suggestion.exposedAt(),
                suggestion.expiresAt(),
                suggestion.questionSetId(),
                suggestion.parentTopicSuggestionId(),
                suggestion.questions()
        );
        for (SseEmitter emitter : roomEmitters) {
            try {
                emitter.send(SseEmitter.event()
                        .id("evt_" + suggestion.suggestionId())
                        .name(SUGGESTION_CREATED_EVENT)
                        .data(payload));
            } catch (IOException | IllegalStateException exception) {
                remove(callRoomId, emitter);
                emitter.completeWithError(exception);
            }
        }
    }

    private void remove(Integer callRoomId, SseEmitter emitter) {
        Set<SseEmitter> roomEmitters = emittersByCallRoom.get(callRoomId);
        if (roomEmitters == null) {
            return;
        }
        roomEmitters.remove(emitter);
        if (roomEmitters.isEmpty()) {
            emittersByCallRoom.remove(callRoomId, roomEmitters);
        }
    }

    public record SuggestionCreatedEvent(
            Integer callRoomId,
            String suggestionId,
            ConversationSuggestionService.SuggestionType suggestionType,
            String question,
            String topicKey,
            String topicName,
            String matchType,
            java.math.BigDecimal semanticSimilarity,
            Integer priority,
            String evidenceText,
            java.time.Instant createdAt,
            java.time.Instant exposedAt,
            java.time.Instant expiresAt,
            String questionSetId,
            String parentTopicSuggestionId,
            java.util.List<ConversationSuggestionService.QuestionItem> questions
    ) {
    }
}
