package com.callmebaby.conversation;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;

import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.callroom.service.CallRoomRedisService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.ObjectMapper;

/** 통화 중 대화 제안 저장과 상태 관리 */
@Service
public class ConversationSuggestionService {
    private static final Logger log = LoggerFactory.getLogger(ConversationSuggestionService.class);
    private static final String SUGGESTION_ID_PREFIX = "sug_";
    private static final String QUESTION_SET_ID_PREFIX = "qset_";
    private static final int HASH_LENGTH = 24;
    private static final int QUESTION_COUNT = 3;
    private static final int MAX_CAS_RETRIES = 100;
    private static final Duration UNEXPOSED_TOPIC_TTL = Duration.ofSeconds(20);
    private static final int DIRECT_PRIORITY = 300;
    private static final int CONTEXT_PRIORITY = 200;
    private static final int SEMANTIC_PRIORITY = 100;
    private static final int QUESTION_SET_PRIORITY = 1_000;

    private final CallRoomRepository callRoomRepository;
    private final CallRoomRedisService redisService;
    private final ObjectMapper objectMapper;
    private final AiTopicClient aiTopicClient;
    private final ConversationSuggestionEventBroker eventBroker;
    private final Clock clock;

    @Autowired
    public ConversationSuggestionService(
            CallRoomRepository callRoomRepository,
            CallRoomRedisService redisService,
            ObjectMapper objectMapper,
            AiTopicClient aiTopicClient,
            ConversationSuggestionEventBroker eventBroker
    ) {
        this(
                callRoomRepository,
                redisService,
                objectMapper,
                aiTopicClient,
                eventBroker,
                Clock.systemUTC()
        );
    }

    ConversationSuggestionService(
            CallRoomRepository callRoomRepository,
            CallRoomRedisService redisService,
            ObjectMapper objectMapper,
            AiTopicClient aiTopicClient,
            ConversationSuggestionEventBroker eventBroker,
            Clock clock
    ) {
        this.callRoomRepository = callRoomRepository;
        this.redisService = redisService;
        this.objectMapper = objectMapper;
        this.aiTopicClient = aiTopicClient;
        this.eventBroker = eventBroker;
        this.clock = clock;
    }

    // 실시간 토픽 추천 원자 저장
    public List<SuggestionResponse> saveTopicConfirmations(
            Integer callRoomId,
            Integer childId,
            AiTopicClient.AnalyzeEventResult analysis
    ) {
        return updateSuggestions(callRoomId, currentSuggestions -> {
            Map<String, StoredSuggestion> suggestions = indexed(currentSuggestions);
            Instant now = clock.instant();
            boolean expiredRemoved = suggestions.values().removeIf(item -> isExpired(item, now));
            List<StoredSuggestion> changedSuggestions = new ArrayList<>();
            Optional<AiTopicClient.TopicCandidate> selectedTopic = analysis.topics().stream()
                    .filter(this::isStorable)
                    .max(Comparator.comparingInt(ConversationSuggestionService::priority));

            if (selectedTopic.isPresent()) {
                AiTopicClient.TopicCandidate topic = selectedTopic.get();
                Optional<StoredSuggestion> existing = findAvailableTopic(
                        suggestions.values().stream().toList(),
                        topic.topicKey()
                );
                if (existing.isPresent() && existing.get().exposedAt() == null) {
                    StoredSuggestion updated = existing.get().withTopicEvidence(
                            analysis.eventId(),
                            topic,
                            priority(topic),
                            now,
                            now.plus(UNEXPOSED_TOPIC_TTL)
                    );
                    suggestions.put(updated.suggestionId(), updated);
                    changedSuggestions.add(updated);
                } else if (existing.isEmpty()) {
                    String suggestionId = suggestionId(callRoomId, analysis.eventId(), topic.topicKey());
                    StoredSuggestion suggestion = new StoredSuggestion(
                            suggestionId,
                            SuggestionType.TOPIC_CONFIRMATION,
                            topic.promptText().trim(),
                            topic.topicKey().trim(),
                            topic.topicName(),
                            primaryMatchType(topic),
                            semanticSimilarity(topic),
                            priority(topic),
                            evidenceText(topic),
                            childId,
                            analysis.eventId(),
                            SuggestionStatus.AVAILABLE,
                            now,
                            null,
                            null,
                            now.plus(UNEXPOSED_TOPIC_TTL),
                            null,
                            null,
                            null,
                            null,
                            null,
                            null,
                            null,
                            List.of()
                    );
                    suggestions.put(suggestionId, suggestion);
                    changedSuggestions.add(suggestion);
                }
            }

            return new SuggestionMutation<>(
                    suggestions.values().stream().toList(),
                    changedSuggestions.stream().map(StoredSuggestion::toResponse).toList(),
                    expiredRemoved || !changedSuggestions.isEmpty()
            );
        });
    }

    // 추천 노출 상태 원자 저장
    public SuggestionResponse markExposed(
            Integer parentId,
            Integer callRoomId,
            String suggestionId
    ) {
        verifyOwnership(parentId, callRoomId);
        StoredSuggestion target = findAvailableSuggestion(load(callRoomId), suggestionId, clock.instant());
        if (target.exposedAt() != null) {
            return target.toResponse();
        }

        if (target.suggestionType() == SuggestionType.TOPIC_CONFIRMATION) {
            aiTopicClient.markPromptExposed(callRoomId, new AiTopicClient.PromptExposedRequest(
                    target.childId(),
                    target.suggestionId(),
                    target.topicKey(),
                    target.sourceEventId()
            ));
        }

        return updateSuggestions(callRoomId, suggestions -> {
            for (int index = 0; index < suggestions.size(); index++) {
                StoredSuggestion current = suggestions.get(index);
                if (!current.suggestionId().equals(suggestionId)) {
                    continue;
                }
                if (isExpired(current, clock.instant())) {
                    throw new BusinessException(ErrorCode.RESOURCE_NOT_FOUND);
                }
                if (current.exposedAt() != null) {
                    return new SuggestionMutation<>(suggestions, current.toResponse(), false);
                }

                StoredSuggestion exposed = current.withExposedAt(clock.instant());
                suggestions.set(index, exposed);
                return new SuggestionMutation<>(suggestions, exposed.toResponse(), true);
            }
            throw new BusinessException(ErrorCode.RESOURCE_NOT_FOUND);
        });
    }

    public SuggestionListResponse getAvailable(Integer parentId, Integer callRoomId) {
        verifyOwnership(parentId, callRoomId);
        Instant now = clock.instant();
        List<SuggestionResponse> items = load(callRoomId).stream()
                .filter(item -> item.status() == SuggestionStatus.AVAILABLE)
                .filter(item -> !isExpired(item, now))
                .sorted(suggestionOrder())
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

    // 추천 선택 상태 원자 저장
    public SuggestionResponse updateStatus(
            Integer parentId,
            Integer callRoomId,
            String suggestionId,
            SuggestionStatus requestedStatus
    ) {
        verifyOwnership(parentId, callRoomId);
        if (requestedStatus == null || requestedStatus == SuggestionStatus.AVAILABLE) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        StatusUpdate statusUpdate = updateSuggestions(callRoomId, suggestions -> {
            for (int index = 0; index < suggestions.size(); index++) {
                StoredSuggestion current = suggestions.get(index);
                if (!current.suggestionId().equals(suggestionId)) {
                    continue;
                }
                if (isExpired(current, clock.instant())) {
                    throw new BusinessException(ErrorCode.RESOURCE_NOT_FOUND);
                }
                if (current.suggestionType() == SuggestionType.QUESTION
                        && requestedStatus == SuggestionStatus.SELECTED) {
                    throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
                }
                if (current.status() == requestedStatus) {
                    return new SuggestionMutation<>(
                            suggestions,
                            new StatusUpdate(current, false),
                            false
                    );
                }
                if (current.status() != SuggestionStatus.AVAILABLE || current.exposedAt() == null) {
                    throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
                }

                StoredSuggestion changed = current.withStatus(requestedStatus, clock.instant());
                suggestions.set(index, changed);
                return new SuggestionMutation<>(
                        suggestions,
                        new StatusUpdate(changed, true),
                        true
                );
            }
            throw new BusinessException(ErrorCode.RESOURCE_NOT_FOUND);
        });
        StoredSuggestion updated = statusUpdate.suggestion();

        if (statusUpdate.changed() && updated.suggestionType() == SuggestionType.TOPIC_CONFIRMATION) {
            AiTopicClient.RealtimeDecision decision = requestedStatus == SuggestionStatus.SELECTED
                    ? AiTopicClient.RealtimeDecision.CONTINUE
                    : AiTopicClient.RealtimeDecision.SKIP;
            try {
                aiTopicClient.recordDecision(callRoomId, new AiTopicClient.ParentDecisionRequest(
                        updated.childId(),
                        updated.suggestionId(),
                        decisionId(updated.suggestionId()),
                        decision
                ));
            } catch (RuntimeException exception) {
                rollbackStatus(callRoomId, updated);
                throw exception;
            }
        }

        generateQuestionsIfNeeded(callRoomId, updated);
        return updated.toResponse();
    }

    // AI 전달 실패 상태 복구
    private void rollbackStatus(Integer callRoomId, StoredSuggestion expected) {
        updateSuggestions(callRoomId, suggestions -> {
            for (int index = 0; index < suggestions.size(); index++) {
                StoredSuggestion current = suggestions.get(index);
                if (!current.equals(expected)) {
                    continue;
                }
                StoredSuggestion restored = current.withStatus(SuggestionStatus.AVAILABLE, clock.instant());
                suggestions.set(index, restored);
                return new SuggestionMutation<>(suggestions, null, true);
            }
            return new SuggestionMutation<>(suggestions, null, false);
        });
    }

    // 선택 토픽 후속 질문 생성
    private void generateQuestionsIfNeeded(
            Integer callRoomId,
            StoredSuggestion topicConfirmation
    ) {
        if (topicConfirmation.suggestionType() != SuggestionType.TOPIC_CONFIRMATION
                || topicConfirmation.status() != SuggestionStatus.SELECTED) {
            return;
        }

        String questionSetId = questionSetId(topicConfirmation.suggestionId());
        try {
            AiTopicClient.QuestionGenerationResult result = aiTopicClient.generateQuestions(
                    callRoomId,
                    new AiTopicClient.QuestionGenerationRequest(
                            topicConfirmation.childId(),
                            topicConfirmation.suggestionId(),
                            questionSetId,
                            QUESTION_COUNT
                    )
            );
            if (!topicConfirmation.topicKey().equals(result.topicKey())) {
                throw new BusinessException(ErrorCode.AI_SERVICE_UNAVAILABLE);
            }
            saveGeneratedQuestions(callRoomId, topicConfirmation, result);
        } catch (BusinessException exception) {
            if (exception.errorCode() != ErrorCode.AI_SERVICE_UNAVAILABLE) {
                throw exception;
            }
            log.warn(
                    "AI question generation failed. callRoomId={}, suggestionId={}",
                    callRoomId,
                    topicConfirmation.suggestionId()
            );
        }
    }

    // 생성 질문 원자 저장
    private void saveGeneratedQuestions(
            Integer callRoomId,
            StoredSuggestion topicConfirmation,
            AiTopicClient.QuestionGenerationResult result
    ) {
        StoredSuggestion created = updateSuggestions(callRoomId, currentSuggestions -> {
            Map<String, StoredSuggestion> suggestions = indexed(currentSuggestions);
            Instant createdAt = clock.instant();
            String suggestionId = suggestionId(callRoomId, "QUESTION_SET", result.questionSetId());
            StoredSuggestion existing = suggestions.get(suggestionId);
            if (existing != null) {
                return new SuggestionMutation<>(
                        suggestions.values().stream().toList(),
                        null,
                        false
                );
            }

            List<QuestionItem> questions = result.questions().stream()
                    .map(question -> new QuestionItem(
                            question.questionId(),
                            question.text().trim(),
                            question.templateId(),
                            question.purpose()
                    ))
                    .toList();
            if (questions.size() != QUESTION_COUNT) {
                throw new BusinessException(ErrorCode.AI_SERVICE_UNAVAILABLE);
            }

            StoredSuggestion questionSet = new StoredSuggestion(
                    suggestionId,
                    SuggestionType.QUESTION,
                    questions.getFirst().text(),
                    result.topicKey(),
                    topicConfirmation.topicName(),
                    null,
                    null,
                    QUESTION_SET_PRIORITY,
                    topicConfirmation.evidenceText(),
                    topicConfirmation.childId(),
                    topicConfirmation.sourceEventId(),
                    SuggestionStatus.AVAILABLE,
                    createdAt,
                    null,
                    null,
                    null,
                    result.questionSetId(),
                    null,
                    null,
                    result.mode(),
                    result.generator(),
                    result.version(),
                    topicConfirmation.suggestionId(),
                    questions
            );
            suggestions.put(suggestionId, questionSet);

            return new SuggestionMutation<>(
                    suggestions.values().stream().toList(),
                    questionSet,
                    true
            );
        });
        if (created != null) {
            eventBroker.publish(callRoomId, created.toResponse());
        }
    }

    private boolean isStorable(AiTopicClient.TopicCandidate topic) {
        return topic.realtimePromptEligible()
                && topic.topicKey() != null
                && !topic.topicKey().isBlank()
                && topic.promptText() != null
                && !topic.promptText().isBlank();
    }

    // 동일 토픽 미처리 추천 확인
    private Optional<StoredSuggestion> findAvailableTopic(
            List<StoredSuggestion> suggestions,
            String topicKey
    ) {
        return suggestions.stream()
                .filter(suggestion -> suggestion.suggestionType() == SuggestionType.TOPIC_CONFIRMATION
                        && suggestion.status() == SuggestionStatus.AVAILABLE
                        && suggestion.topicKey().equals(topicKey))
                .findFirst();
    }

    private static int priority(AiTopicClient.TopicCandidate topic) {
        int priority = switch (primaryMatchType(topic)) {
            case "STRONG_DIRECT", "DIRECT" -> DIRECT_PRIORITY;
            case "CONTEXT_REQUIRED" -> CONTEXT_PRIORITY;
            default -> SEMANTIC_PRIORITY;
        };
        if ("POSITIVE".equals(topic.preference())) {
            priority += 30;
        }
        if ("RELATED_TO_ACTIVE".equals(topic.relationToActive())) {
            priority += 10;
        }
        Integer utteranceCount = topic.evidence() == null
                ? null
                : topic.evidence().accumulatedUtteranceCount();
        if (utteranceCount != null && utteranceCount > 1) {
            priority += Math.min(20, (utteranceCount - 1) * 5);
        }
        return priority;
    }

    private static String primaryMatchType(AiTopicClient.TopicCandidate topic) {
        List<String> matchTypes = topic.matchTypes() == null ? List.of() : topic.matchTypes();
        if (matchTypes.contains("STRONG_DIRECT")) {
            return "STRONG_DIRECT";
        }
        // Compatibility with topic sessions produced before policy v4.
        if (matchTypes.contains("DIRECT")) {
            return "DIRECT";
        }
        if (matchTypes.contains("CONTEXT_REQUIRED")) {
            return "CONTEXT_REQUIRED";
        }
        if (matchTypes.contains("SEMANTIC")) {
            return "SEMANTIC";
        }
        if ("DIRECT_MATCH".equals(topic.realtimeEligibilityReason())) {
            return "STRONG_DIRECT";
        }
        return "SEMANTIC";
    }

    private static java.math.BigDecimal semanticSimilarity(AiTopicClient.TopicCandidate topic) {
        return topic.evidence() == null ? null : topic.evidence().semanticSimilarity();
    }

    private static String evidenceText(AiTopicClient.TopicCandidate topic) {
        if (topic.evidence() == null || topic.evidence().text() == null) {
            return null;
        }
        String text = topic.evidence().text().trim();
        return text.isEmpty() ? null : text;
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

    // 추천 단건 조회
    private StoredSuggestion findAvailableSuggestion(
            List<StoredSuggestion> suggestions,
            String suggestionId,
            Instant now
    ) {
        return suggestions.stream()
                .filter(item -> item.suggestionId().equals(suggestionId))
                .filter(item -> item.status() == SuggestionStatus.AVAILABLE)
                .filter(item -> !isExpired(item, now))
                .findFirst()
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    private boolean isExpired(StoredSuggestion suggestion, Instant now) {
        Instant expiresAt = effectiveExpiresAt(suggestion);
        return suggestion.suggestionType() == SuggestionType.TOPIC_CONFIRMATION
                && suggestion.status() == SuggestionStatus.AVAILABLE
                && suggestion.exposedAt() == null
                && expiresAt != null
                && !now.isBefore(expiresAt);
    }

    private static Instant effectiveExpiresAt(StoredSuggestion suggestion) {
        if (suggestion.suggestionType() != SuggestionType.TOPIC_CONFIRMATION
                || suggestion.exposedAt() != null) {
            return null;
        }
        if (suggestion.expiresAt() != null) {
            return suggestion.expiresAt();
        }
        return suggestion.createdAt() == null
                ? null
                : suggestion.createdAt().plus(UNEXPOSED_TOPIC_TTL);
    }

    private Comparator<StoredSuggestion> suggestionOrder() {
        return Comparator
                .comparing((StoredSuggestion item) -> item.exposedAt() != null)
                .reversed()
                .thenComparing(
                        item -> item.priority() == null ? 0 : item.priority(),
                        Comparator.reverseOrder()
                )
                .thenComparing(
                        StoredSuggestion::createdAt,
                        Comparator.nullsLast(Comparator.reverseOrder())
                );
    }

    private Map<String, StoredSuggestion> indexed(List<StoredSuggestion> suggestions) {
        Map<String, StoredSuggestion> indexed = new LinkedHashMap<>();
        suggestions.forEach(item -> indexed.put(item.suggestionId(), item));
        return indexed;
    }

    // 추천 목록 낙관적 갱신
    private <T> T updateSuggestions(
            Integer callRoomId,
            Function<List<StoredSuggestion>, SuggestionMutation<T>> operation
    ) {
        for (int attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
            Optional<String> storedPayload = redisService.findSuggestions(callRoomId);
            List<StoredSuggestion> current = storedPayload
                    .map(this::deserialize)
                    .map(SuggestionStore::items)
                    .map(ArrayList::new)
                    .orElseGet(ArrayList::new);
            SuggestionMutation<T> mutation = operation.apply(current);
            if (!mutation.changed()) {
                return mutation.result();
            }

            String updatedPayload = serialize(mutation.suggestions());
            if (redisService.compareAndSetSuggestions(callRoomId, storedPayload, updatedPayload)) {
                return mutation.result();
            }
        }
        throw storageFailure();
    }

    // 추천 목록 직렬화
    private String serialize(List<StoredSuggestion> suggestions) {
        try {
            return objectMapper.writeValueAsString(new SuggestionStore(List.copyOf(suggestions)));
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

    private String questionSetId(String suggestionId) {
        return QUESTION_SET_ID_PREFIX
                + suggestionId.substring(SUGGESTION_ID_PREFIX.length());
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
            String topicName,
            String matchType,
            java.math.BigDecimal semanticSimilarity,
            Integer priority,
            String evidenceText,
            SuggestionStatus status,
            Instant createdAt,
            Instant exposedAt,
            Instant expiresAt,
            Instant selectedAt,
            String questionSetId,
            String parentTopicSuggestionId,
            List<QuestionItem> questions
    ) {
        public SuggestionResponse(
                String suggestionId,
                SuggestionType suggestionType,
                String question,
                String topicKey,
                SuggestionStatus status,
                Instant createdAt,
                Instant selectedAt
        ) {
            this(
                    suggestionId,
                    suggestionType,
                    question,
                    topicKey,
                    topicKey,
                    null,
                    null,
                    0,
                    null,
                    status,
                    createdAt,
                    null,
                    null,
                    selectedAt,
                    null,
                    null,
                    List.of()
            );
        }
    }

    public record QuestionItem(
            String questionId,
            String text,
            String templateId,
            String purpose
    ) {
        public QuestionItem(String questionId, String text) {
            this(questionId, text, null, null);
        }
    }

    private record SuggestionStore(List<StoredSuggestion> items) {
    }

    private record SuggestionMutation<T>(
            List<StoredSuggestion> suggestions,
            T result,
            boolean changed
    ) {
    }

    private record StatusUpdate(StoredSuggestion suggestion, boolean changed) {
    }

    private record StoredSuggestion(
            String suggestionId,
            SuggestionType suggestionType,
            String question,
            String topicKey,
            String topicName,
            String matchType,
            java.math.BigDecimal semanticSimilarity,
            Integer priority,
            String evidenceText,
            Integer childId,
            String sourceEventId,
            SuggestionStatus status,
            Instant createdAt,
            Instant exposedAt,
            Instant selectedAt,
            Instant expiresAt,
            String questionSetId,
            String sourceQuestionId,
            String templateId,
            String generationMode,
            String generator,
            String generatorVersion,
            String parentTopicSuggestionId,
            List<QuestionItem> questions
    ) {
        private StoredSuggestion withStatus(SuggestionStatus nextStatus, Instant changedAt) {
            return new StoredSuggestion(
                    suggestionId,
                    suggestionType,
                    question,
                    topicKey,
                    topicName,
                    matchType,
                    semanticSimilarity,
                    priority,
                    evidenceText,
                    childId,
                    sourceEventId,
                    nextStatus,
                    createdAt,
                    exposedAt,
                    nextStatus == SuggestionStatus.SELECTED ? changedAt : null,
                    effectiveExpiresAt(this),
                    questionSetId,
                    sourceQuestionId,
                    templateId,
                    generationMode,
                    generator,
                    generatorVersion,
                    parentTopicSuggestionId,
                    questions
            );
        }

        private StoredSuggestion withExposedAt(Instant exposedAt) {
            return new StoredSuggestion(
                    suggestionId,
                    suggestionType,
                    question,
                    topicKey,
                    topicName,
                    matchType,
                    semanticSimilarity,
                    priority,
                    evidenceText,
                    childId,
                    sourceEventId,
                    status,
                    createdAt,
                    exposedAt,
                    selectedAt,
                    null,
                    questionSetId,
                    sourceQuestionId,
                    templateId,
                    generationMode,
                    generator,
                    generatorVersion,
                    parentTopicSuggestionId,
                    questions
            );
        }

        private StoredSuggestion withTopicEvidence(
                String nextSourceEventId,
                AiTopicClient.TopicCandidate topic,
                int nextPriority,
                Instant nextCreatedAt,
                Instant nextExpiresAt
        ) {
            return new StoredSuggestion(
                    suggestionId,
                    suggestionType,
                    topic.promptText().trim(),
                    topic.topicKey().trim(),
                    topic.topicName(),
                    ConversationSuggestionService.primaryMatchType(topic),
                    ConversationSuggestionService.semanticSimilarity(topic),
                    nextPriority,
                    ConversationSuggestionService.evidenceText(topic),
                    childId,
                    nextSourceEventId,
                    status,
                    nextCreatedAt,
                    exposedAt,
                    selectedAt,
                    nextExpiresAt,
                    questionSetId,
                    sourceQuestionId,
                    templateId,
                    generationMode,
                    generator,
                    generatorVersion,
                    parentTopicSuggestionId,
                    questions
            );
        }

        private SuggestionResponse toResponse() {
            String responseTopicName = topicName == null || topicName.isBlank()
                    ? topicKey
                    : topicName;
            return new SuggestionResponse(
                    suggestionId,
                    suggestionType,
                    question,
                    topicKey,
                    responseTopicName,
                    matchType,
                    semanticSimilarity,
                    priority,
                    evidenceText,
                    status,
                    createdAt,
                    exposedAt,
                    effectiveExpiresAt(this),
                    selectedAt,
                    questionSetId,
                    parentTopicSuggestionId,
                    questions == null ? List.of() : List.copyOf(questions)
            );
        }
    }
}
