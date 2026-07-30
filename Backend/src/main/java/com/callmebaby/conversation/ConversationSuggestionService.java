package com.callmebaby.conversation;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.callroom.service.CallRoomRedisService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/** 통화 중 대화 제안 저장과 상태 관리 */
@Service
public class ConversationSuggestionService {
    private static final String SUGGESTION_ID_PREFIX = "sug_";
    private static final int HASH_LENGTH = 24;

    private final CallRoomRepository callRoomRepository;
    private final CallRoomRedisService redisService;
    private final ObjectMapper objectMapper;
    private final AiTopicClient aiTopicClient;
    private final Clock clock;

    @Autowired
    public ConversationSuggestionService(
            CallRoomRepository callRoomRepository,
            CallRoomRedisService redisService,
            ObjectMapper objectMapper,
            AiTopicClient aiTopicClient
    ) {
        this(callRoomRepository, redisService, objectMapper, aiTopicClient, Clock.systemUTC());
    }

    ConversationSuggestionService(
            CallRoomRepository callRoomRepository,
            CallRoomRedisService redisService,
            ObjectMapper objectMapper,
            AiTopicClient aiTopicClient,
            Clock clock
    ) {
        this.callRoomRepository = callRoomRepository;
        this.redisService = redisService;
        this.objectMapper = objectMapper;
        this.aiTopicClient = aiTopicClient;
        this.clock = clock;
    }

    /** 동일 STT 이벤트 재처리 시 같은 제안 유지 */
    public synchronized List<SuggestionResponse> saveTopicConfirmations(
            Integer callRoomId,
            Integer childId,
            AiTopicClient.AnalyzeEventResult analysis
    ) {
        Map<String, StoredSuggestion> suggestions = indexed(load(callRoomId));
        List<StoredSuggestion> created = new ArrayList<>();
        boolean changed = false;

        for (AiTopicClient.TopicCandidate topic : analysis.topics()) {
            if (!isStorable(topic)) {
                continue;
            }

            String suggestionId = suggestionId(callRoomId, analysis.eventId(), topic.topicKey());
            if (suggestions.containsKey(suggestionId)) {
                continue;
            }

            StoredSuggestion suggestion = new StoredSuggestion(
                    suggestionId,
                    SuggestionType.TOPIC_CONFIRMATION,
                    topic.promptText().trim(),
                    topic.topicKey().trim(),
                    childId,
                    analysis.eventId(),
                    SuggestionStatus.AVAILABLE,
                    clock.instant(),
                    null,
                    null
            );
            suggestions.put(suggestionId, suggestion);
            created.add(suggestion);
            changed = true;
        }

        if (changed) {
            save(callRoomId, suggestions.values().stream().toList());
        }
        return created.stream().map(StoredSuggestion::toResponse).toList();
    }

    public synchronized SuggestionResponse markExposed(
            Integer parentId,
            Integer callRoomId,
            String suggestionId
    ) {
        verifyOwnership(parentId, callRoomId);
        List<StoredSuggestion> suggestions = new ArrayList<>(load(callRoomId));
        for (int index = 0; index < suggestions.size(); index++) {
            StoredSuggestion current = suggestions.get(index);
            if (!current.suggestionId().equals(suggestionId)) {
                continue;
            }
            if (current.exposedAt() != null) {
                return current.toResponse();
            }

            aiTopicClient.markPromptExposed(callRoomId, new AiTopicClient.PromptExposedRequest(
                    current.childId(),
                    current.suggestionId(),
                    current.topicKey(),
                    current.sourceEventId()
            ));
            StoredSuggestion exposed = current.withExposedAt(clock.instant());
            suggestions.set(index, exposed);
            save(callRoomId, suggestions);
            return exposed.toResponse();
        }
        throw new BusinessException(ErrorCode.RESOURCE_NOT_FOUND);
    }

    public SuggestionListResponse getAvailable(Integer parentId, Integer callRoomId) {
        verifyOwnership(parentId, callRoomId);
        List<SuggestionResponse> items = load(callRoomId).stream()
                .filter(item -> item.status() == SuggestionStatus.AVAILABLE)
                .map(StoredSuggestion::toResponse)
                .toList();
        return new SuggestionListResponse(items);
    }

    public SuggestionListResponse getUsed(Integer parentId, Integer callRoomId) {
        verifyOwnership(parentId, callRoomId);
        List<SuggestionResponse> items = load(callRoomId).stream()
                .filter(item -> item.suggestionType() == SuggestionType.QUESTION)
                .filter(item -> item.status() == SuggestionStatus.SELECTED)
                .map(StoredSuggestion::toResponse)
                .toList();
        return new SuggestionListResponse(items);
    }

    public synchronized SuggestionResponse updateStatus(
            Integer parentId,
            Integer callRoomId,
            String suggestionId,
            SuggestionStatus requestedStatus
    ) {
        verifyOwnership(parentId, callRoomId);
        if (requestedStatus == null || requestedStatus == SuggestionStatus.AVAILABLE) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        List<StoredSuggestion> suggestions = new ArrayList<>(load(callRoomId));
        for (int index = 0; index < suggestions.size(); index++) {
            StoredSuggestion current = suggestions.get(index);
            if (!current.suggestionId().equals(suggestionId)) {
                continue;
            }
            if (current.status() == requestedStatus) {
                return current.toResponse();
            }
            if (current.status() != SuggestionStatus.AVAILABLE) {
                throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
            }
            if (current.exposedAt() == null) {
                throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
            }

            AiTopicClient.RealtimeDecision decision = requestedStatus == SuggestionStatus.SELECTED
                    ? AiTopicClient.RealtimeDecision.CONTINUE
                    : AiTopicClient.RealtimeDecision.SKIP;
            aiTopicClient.recordDecision(callRoomId, new AiTopicClient.ParentDecisionRequest(
                    current.childId(),
                    current.suggestionId(),
                    decisionId(current.suggestionId()),
                    decision
            ));

            StoredSuggestion updated = current.withStatus(requestedStatus, clock.instant());
            suggestions.set(index, updated);
            save(callRoomId, suggestions);
            return updated.toResponse();
        }

        throw new BusinessException(ErrorCode.RESOURCE_NOT_FOUND);
    }

    private boolean isStorable(AiTopicClient.TopicCandidate topic) {
        return topic.realtimePromptEligible()
                && topic.topicKey() != null
                && !topic.topicKey().isBlank()
                && topic.promptText() != null
                && !topic.promptText().isBlank();
    }

    private void verifyOwnership(Integer parentId, Integer callRoomId) {
        callRoomRepository.findByIdAndChild_Parent_Id(callRoomId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    private List<StoredSuggestion> load(Integer callRoomId) {
        return redisService.findSuggestions(callRoomId)
                .map(this::deserialize)
                .map(SuggestionStore::items)
                .orElseGet(List::of);
    }

    private Map<String, StoredSuggestion> indexed(List<StoredSuggestion> suggestions) {
        Map<String, StoredSuggestion> indexed = new LinkedHashMap<>();
        suggestions.forEach(item -> indexed.put(item.suggestionId(), item));
        return indexed;
    }

    private void save(Integer callRoomId, List<StoredSuggestion> suggestions) {
        try {
            redisService.saveSuggestions(
                    callRoomId,
                    objectMapper.writeValueAsString(new SuggestionStore(List.copyOf(suggestions)))
            );
        } catch (BusinessException exception) {
            throw exception;
        } catch (Exception exception) {
            throw storageFailure();
        }
    }

    private SuggestionStore deserialize(String payload) {
        try {
            SuggestionStore store = objectMapper.readValue(payload, SuggestionStore.class);
            if (store == null || store.items() == null) {
                throw storageFailure();
            }
            return new SuggestionStore(List.copyOf(store.items()));
        } catch (BusinessException exception) {
            throw exception;
        } catch (Exception exception) {
            throw storageFailure();
        }
    }

    private BusinessException storageFailure() {
        return new BusinessException(
                ErrorCode.INTERNAL_SERVER_ERROR,
                "Conversation suggestion storage is invalid"
        );
    }

    private String suggestionId(Integer callRoomId, String eventId, String topicKey) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(
                    (callRoomId + "|" + eventId + "|" + topicKey).getBytes(StandardCharsets.UTF_8)
            );
            return SUGGESTION_ID_PREFIX + HexFormat.of().formatHex(hash).substring(0, HASH_LENGTH);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    private String decisionId(String suggestionId) {
        return "dec_" + suggestionId.substring(SUGGESTION_ID_PREFIX.length());
    }

    public enum SuggestionType {
        TOPIC_CONFIRMATION,
        QUESTION
    }

    public enum SuggestionStatus {
        AVAILABLE,
        SELECTED,
        HIDDEN
    }

    public record SuggestionListResponse(List<SuggestionResponse> items) {
    }

    public record SuggestionResponse(
            String suggestionId,
            SuggestionType suggestionType,
            String question,
            String topicKey,
            SuggestionStatus status,
            Instant createdAt,
            Instant selectedAt
    ) {
    }

    private record SuggestionStore(List<StoredSuggestion> items) {
    }

    private record StoredSuggestion(
            String suggestionId,
            SuggestionType suggestionType,
            String question,
            String topicKey,
            Integer childId,
            String sourceEventId,
            SuggestionStatus status,
            Instant createdAt,
            Instant exposedAt,
            Instant selectedAt
    ) {
        private StoredSuggestion withStatus(SuggestionStatus nextStatus, Instant changedAt) {
            return new StoredSuggestion(
                    suggestionId,
                    suggestionType,
                    question,
                    topicKey,
                    childId,
                    sourceEventId,
                    nextStatus,
                    createdAt,
                    exposedAt,
                    nextStatus == SuggestionStatus.SELECTED ? changedAt : null
            );
        }

        private StoredSuggestion withExposedAt(Instant exposedAt) {
            return new StoredSuggestion(
                    suggestionId,
                    suggestionType,
                    question,
                    topicKey,
                    childId,
                    sourceEventId,
                    status,
                    createdAt,
                    exposedAt,
                    selectedAt
            );
        }

        private SuggestionResponse toResponse() {
            return new SuggestionResponse(
                    suggestionId,
                    suggestionType,
                    question,
                    topicKey,
                    status,
                    createdAt,
                    selectedAt
            );
        }
    }
}
