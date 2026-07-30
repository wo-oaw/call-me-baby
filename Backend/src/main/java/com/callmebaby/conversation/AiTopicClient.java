package com.callmebaby.conversation;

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
}
