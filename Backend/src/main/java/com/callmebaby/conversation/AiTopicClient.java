package com.callmebaby.conversation;

import java.time.Instant;
import java.util.List;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** 확정 아이 STT를 AI 토픽 세션 API로 전달 */
public class AiTopicClient {
    public static final String INTERNAL_API_KEY_HEADER = "X-Internal-Api-Key";
    private static final String EVENT_PATH = "/internal/ai/topic-sessions/events";
    private static final String PROMPT_PATH = "/internal/ai/topic-sessions/{callRoomId}/prompts";
    private static final String DECISION_PATH = "/internal/ai/topic-sessions/{callRoomId}/decisions";
    private static final String QUESTION_PATH = "/internal/ai/topic-sessions/{callRoomId}/questions";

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
            String promptText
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
}
