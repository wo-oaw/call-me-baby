package com.callmebaby.conversation;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** 확정 아이 STT를 AI 토픽 세션 API로 전달 */
public class AiTopicClient {
    private static final Logger log = LoggerFactory.getLogger(AiTopicClient.class);
    public static final String INTERNAL_API_KEY_HEADER = "X-Internal-Api-Key";
    public static final String REQUEST_ID_HEADER = "X-Request-Id";
    private static final String EVENT_PATH = "/internal/ai/topic-sessions/events";
    private static final String PROMPT_PATH = "/internal/ai/topic-sessions/{callRoomId}/prompts";
    private static final String DECISION_PATH = "/internal/ai/topic-sessions/{callRoomId}/decisions";
    private static final String QUESTION_PATH = "/internal/ai/topic-sessions/{callRoomId}/questions";
    private static final String SESSION_PATH = "/internal/ai/topic-sessions/{callRoomId}";
    private static final String INTEREST_CANDIDATES_PATH =
            "/internal/ai/topic-sessions/{callRoomId}/interest-candidates";

    private final RestClient restClient;

    public AiTopicClient(RestClient restClient) {
        this.restClient = restClient;
    }

    public AnalyzeEventResult analyze(AnalyzeEventRequest request) {
        try {
            ProcessEventResponse response = restClient.post()
                    .uri(EVENT_PATH)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(request)
                    .retrieve()
                    .body(ProcessEventResponse.class);

            if (response == null
                    || !response.success()
                    || response.data() == null
                    || response.data().analysis() == null) {
                throw unavailable();
            }

            TopicAnalysis analysis = response.data().analysis();
            return new AnalyzeEventResult(
                    response.data().duplicateEvent(),
                    analysis.eventId(),
                    analysis.topics() == null ? List.of() : List.copyOf(analysis.topics())
            );
        } catch (RestClientException exception) {
            throw unavailable();
        }
    }

    /** 부모 화면에 실제로 표시된 토픽 확인 문구 기록 */
    public void markPromptExposed(Integer callRoomId, PromptExposedRequest request) {
        postAction(PROMPT_PATH, callRoomId, request);
    }

    /** 부모의 현재 대화 선호 응답 기록 */
    public void recordDecision(Integer callRoomId, ParentDecisionRequest request) {
        postAction(DECISION_PATH, callRoomId, request);
    }

    /** CONTINUE로 선택된 토픽의 후속 질문 요청 */
    public QuestionGenerationResult generateQuestions(
            Integer callRoomId,
            QuestionGenerationRequest request
    ) {
        try {
            QuestionGenerationResponse response = restClient.post()
                    .uri(QUESTION_PATH, callRoomId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(request)
                    .retrieve()
                    .body(QuestionGenerationResponse.class);

            if (!isValidQuestionResponse(response, callRoomId, request)) {
                throw unavailable();
            }

            QuestionGenerationData data = response.data();
            return new QuestionGenerationResult(
                    data.duplicateQuestionSet(),
                    data.questionSetId(),
                    data.promptId(),
                    data.topicKey(),
                    data.requestedCount(),
                    data.generatedAt(),
                    data.mode(),
                    data.generator(),
                    data.version(),
                    List.copyOf(data.questions()),
                    data.safety()
            );
        } catch (RestClientException exception) {
            throw unavailable();
        }
    }

    /** 통화에 누적된 신호를 부모 확인용 관심사 후보로 종합 */
    public PostCallInterestCandidatesResult summarizeInterestCandidates(
            Integer callRoomId,
            PostCallInterestCandidatesRequest request
    ) {
        String requestId = "be-" + UUID.randomUUID();
        long startedAt = System.nanoTime();
        try {
            PostCallInterestCandidatesResponse response = restClient.post()
                    .uri(INTEREST_CANDIDATES_PATH, callRoomId)
                    .header(REQUEST_ID_HEADER, requestId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(request)
                    .retrieve()
                    .body(PostCallInterestCandidatesResponse.class);

            if (!isValidPostCallInterestResponse(response, callRoomId, request)) {
                log.warn(
                        "event=ai_internal_response_rejected requestId={} path={} callRoomId={} childId={} "
                                + "durationMs={} reason=INVALID_CONTRACT",
                        requestId,
                        INTEREST_CANDIDATES_PATH,
                        callRoomId,
                        request.childId(),
                        elapsedMillis(startedAt)
                );
                throw unavailable();
            }

            PostCallInterestCandidatesData data = response.data();
            PostCallInterestCandidatesResult result = new PostCallInterestCandidatesResult(
                    requestId,
                    data.policyVersion(),
                    data.scoreVersion(),
                    data.evaluatedTopicCount(),
                    data.candidateCount(),
                    data.excludedTopicCount(),
                    Map.copyOf(data.exclusionReasonCounts()),
                    List.copyOf(data.candidates())
            );
            log.info(
                    "event=ai_internal_request_completed requestId={} path={} callRoomId={} childId={} "
                            + "durationMs={} candidateCount={} excludedTopicCount={}",
                    requestId,
                    INTEREST_CANDIDATES_PATH,
                    callRoomId,
                    request.childId(),
                    elapsedMillis(startedAt),
                    result.candidateCount(),
                    result.excludedTopicCount()
            );
            return result;
        } catch (RestClientException exception) {
            log.warn(
                    "event=ai_internal_request_failed requestId={} path={} callRoomId={} childId={} "
                            + "durationMs={} errorType={}",
                    requestId,
                    INTEREST_CANDIDATES_PATH,
                    callRoomId,
                    request.childId(),
                    elapsedMillis(startedAt),
                    exception.getClass().getSimpleName()
            );
            throw unavailable();
        }
    }

    /** 통화 종료 후 그림일기에 전달할 토픽 세션 스냅샷 조회 */
    public TopicSessionSnapshot getSnapshot(Integer callRoomId, Integer childId) {
        try {
            TopicSessionSnapshotResponse response = restClient.get()
                    .uri(uriBuilder -> uriBuilder
                            .path(SESSION_PATH)
                            .queryParam("childId", childId)
                            .build(callRoomId))
                    .retrieve()
                    .body(TopicSessionSnapshotResponse.class);

            if (response == null || !response.success() || response.data() == null) {
                throw unavailable();
            }
            return response.data();
        } catch (RestClientException exception) {
            throw unavailable();
        }
    }

    private boolean isValidPostCallInterestResponse(
            PostCallInterestCandidatesResponse response,
            Integer callRoomId,
            PostCallInterestCandidatesRequest request
    ) {
        if (response == null || !response.success() || response.data() == null) {
            return false;
        }
        PostCallInterestCandidatesData data = response.data();
        if (!"1.0".equals(data.schemaVersion())
                || !callRoomId.equals(data.callRoomId())
                || !request.childId().equals(data.childId())
                || isBlank(data.policyVersion())
                || isBlank(data.scoreVersion())
                || data.evaluatedTopicCount() < 0
                || data.candidateCount() < 0
                || data.excludedTopicCount() < 0
                || data.exclusionReasonCounts() == null
                || data.candidates() == null
                || data.excludedTopics() == null
                || data.candidateCount() != data.candidates().size()
                || data.excludedTopicCount() != data.excludedTopics().size()
                || data.evaluatedTopicCount() != data.candidateCount() + data.excludedTopicCount()) {
            return false;
        }
        return data.candidates().stream().allMatch(this::isValidPostCallInterestCandidate);
    }

    private boolean isValidPostCallInterestCandidate(PostCallInterestCandidate candidate) {
        return candidate != null
                && !isBlank(candidate.topicKey())
                && !isBlank(candidate.catalogInterestName())
                && candidate.score() != null
                && candidate.score().compareTo(BigDecimal.ZERO) >= 0
                && candidate.score().compareTo(BigDecimal.ONE) <= 0
                && !isBlank(candidate.scoreVersion())
                && candidate.rank() != null
                && candidate.rank() > 0;
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private long elapsedMillis(long startedAt) {
        return (System.nanoTime() - startedAt) / 1_000_000;
    }

    private boolean isValidQuestionResponse(
            QuestionGenerationResponse response,
            Integer callRoomId,
            QuestionGenerationRequest request
    ) {
        if (response == null || !response.success() || response.data() == null) {
            return false;
        }
        QuestionGenerationData data = response.data();
        if (!callRoomId.equals(data.callRoomId())
                || !request.childId().equals(data.childId())
                || !request.promptId().equals(data.promptId())
                || !request.questionSetId().equals(data.questionSetId())
                || !request.count().equals(data.requestedCount())
                || data.topicKey() == null
                || data.topicKey().isBlank()
                || data.version() == null
                || data.version().isBlank()
                || data.mode() == null
                || data.mode().isBlank()
                || data.generator() == null
                || data.generator().isBlank()
                || data.generatedAt() == null
                || data.safety() == null
                || !data.safety().passed()
                || data.safety().checks() == null
                || data.questions() == null
                || data.questions().size() != request.count()) {
            return false;
        }
        return data.questions().stream().allMatch(this::isValidQuestion);
    }

    private boolean isValidQuestion(GeneratedQuestion question) {
        return question != null
                && question.questionId() != null
                && !question.questionId().isBlank()
                && question.templateId() != null
                && !question.templateId().isBlank()
                && question.purpose() != null
                && !question.purpose().isBlank()
                && question.text() != null
                && !question.text().isBlank();
    }

    private void postAction(String path, Integer callRoomId, Object request) {
        try {
            ActionResponse response = restClient.post()
                    .uri(path, callRoomId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(request)
                    .retrieve()
                    .body(ActionResponse.class);
            if (response == null || !response.success() || response.data() == null) {
                throw unavailable();
            }
        } catch (RestClientException exception) {
            throw unavailable();
        }
    }

    private BusinessException unavailable() {
        return new BusinessException(ErrorCode.AI_SERVICE_UNAVAILABLE);
    }

    public record AnalyzeEventRequest(
            FinalChildSttEvent event,
            List<ActiveInterest> activeInterests
    ) {
    }

    public record FinalChildSttEvent(
            String schemaVersion,
            String eventId,
            Integer callRoomId,
            Integer childId,
            Integer utteranceIndex,
            String speaker,
            Boolean isFinal,
            String text
    ) {
    }

    public record ActiveInterest(
            Integer interestId,
            String interestKey,
            String name,
            String category
    ) {
    }

    public record PromptExposedRequest(
            Integer childId,
            String promptId,
            String topicKey,
            String sourceEventId
    ) {
    }

    public record ParentDecisionRequest(
            Integer childId,
            String promptId,
            String decisionId,
            RealtimeDecision decision
    ) {
    }

    public record QuestionGenerationRequest(
            Integer childId,
            String promptId,
            String questionSetId,
            Integer count
    ) {
    }

    public record PostCallInterestCandidatesRequest(Integer childId) {
    }

    public enum RealtimeDecision {
        CONTINUE,
        SKIP
    }

    public record AnalyzeEventResult(
            boolean duplicateEvent,
            String eventId,
            List<TopicCandidate> topics
    ) {
    }

    public record QuestionGenerationResult(
            boolean duplicateQuestionSet,
            String questionSetId,
            String promptId,
            String topicKey,
            Integer requestedCount,
            Instant generatedAt,
            String mode,
            String generator,
            String version,
            List<GeneratedQuestion> questions,
            QuestionSafetyResult safety
    ) {
    }

    public record PostCallInterestCandidatesResult(
            String requestId,
            String policyVersion,
            String scoreVersion,
            int evaluatedTopicCount,
            int candidateCount,
            int excludedTopicCount,
            Map<String, Integer> exclusionReasonCounts,
            List<PostCallInterestCandidate> candidates
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record TopicSessionSnapshot(
            String schemaVersion,
            Integer callRoomId,
            Integer childId,
            List<TopicSessionTopic> topics
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record TopicSessionTopic(
            String topicKey,
            String topicName,
            List<Integer> evidenceUtteranceIndexes,
            Map<String, Integer> realtimeDecisionCounts
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record PostCallInterestCandidate(
            String topicKey,
            String catalogInterestName,
            String categoryName,
            BigDecimal score,
            String scoreVersion,
            Integer rank,
            List<String> eligibleReasons
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record GeneratedQuestion(
            String questionId,
            String templateId,
            String purpose,
            String text
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record QuestionSafetyResult(boolean passed, List<String> checks) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record TopicCandidate(
            String topicKey,
            String topicName,
            boolean realtimePromptEligible,
            String realtimeEligibilityReason,
            String promptText,
            List<String> matchTypes,
            String preference,
            String relationToActive,
            TopicEvidence evidence
    ) {
        public TopicCandidate(
                String topicKey,
                String topicName,
                boolean realtimePromptEligible,
                String realtimeEligibilityReason,
                String promptText
        ) {
            this(
                    topicKey,
                    topicName,
                    realtimePromptEligible,
                    realtimeEligibilityReason,
                    promptText,
                    List.of(),
                    "UNKNOWN",
                    "UNRESOLVED",
                    null
            );
        }

        public TopicCandidate(
                String topicKey,
                String topicName,
                boolean realtimePromptEligible,
                String realtimeEligibilityReason,
                String promptText,
                TopicEvidence evidence
        ) {
            this(
                    topicKey,
                    topicName,
                    realtimePromptEligible,
                    realtimeEligibilityReason,
                    promptText,
                    List.of(),
                    "UNKNOWN",
                    "UNRESOLVED",
                    evidence
            );
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record TopicEvidence(
            String text,
            BigDecimal semanticSimilarity,
            List<String> matchedAliases,
            Integer accumulatedUtteranceCount
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record ProcessEventResponse(
            boolean success,
            ProcessEventData data,
            AiError error
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record ProcessEventData(
            String schemaVersion,
            boolean duplicateEvent,
            TopicAnalysis analysis
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record TopicAnalysis(
            String eventId,
            List<TopicCandidate> topics
    ) {
    }

    private record AiError(String code, String message, Object details) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record ActionResponse(boolean success, Object data, AiError error) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record QuestionGenerationResponse(
            boolean success,
            QuestionGenerationData data,
            AiError error
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record QuestionGenerationData(
            boolean duplicateQuestionSet,
            Integer callRoomId,
            Integer childId,
            String questionSetId,
            String promptId,
            String topicKey,
            Integer requestedCount,
            Instant generatedAt,
            String mode,
            String generator,
            String version,
            List<GeneratedQuestion> questions,
            QuestionSafetyResult safety
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record PostCallInterestCandidatesResponse(
            boolean success,
            PostCallInterestCandidatesData data,
            AiError error
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record TopicSessionSnapshotResponse(
            boolean success,
            TopicSessionSnapshot data,
            AiError error
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record PostCallInterestCandidatesData(
            String schemaVersion,
            String policyVersion,
            String scoreVersion,
            Integer callRoomId,
            Integer childId,
            int evaluatedTopicCount,
            int candidateCount,
            int excludedTopicCount,
            Map<String, Integer> exclusionReasonCounts,
            List<PostCallInterestCandidate> candidates,
            List<Object> excludedTopics
    ) {
    }
}
