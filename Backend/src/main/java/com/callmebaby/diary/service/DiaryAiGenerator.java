package com.callmebaby.diary.service;

import java.time.Period;
import java.util.List;
import java.util.UUID;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.conversation.AiTopicClient;
import com.callmebaby.diary.config.DiaryAiProperties;
import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.entity.DiaryFailureCode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.ObjectMapper;

@Component
@ConditionalOnProperty(prefix = "app.diary-ai", name = "enabled", havingValue = "true")
public class DiaryAiGenerator implements DiaryGenerator {
    private static final Logger log = LoggerFactory.getLogger(DiaryAiGenerator.class);
    private static final String GENERATE_PATH = "/internal/ai/diaries/generate";
    private static final int MAX_BODY_CHARACTERS = 500;

    private final RestClient restClient;
    private final DiaryRegenerationSourceStore regenerationSourceStore;
    private final AiTopicClient aiTopicClient;
    private final ObjectMapper objectMapper;

    public DiaryAiGenerator(
            DiaryAiProperties properties,
            DiaryRegenerationSourceStore regenerationSourceStore,
            AiTopicClient aiTopicClient,
            ObjectMapper objectMapper
    ) {
        this.regenerationSourceStore = regenerationSourceStore;
        this.aiTopicClient = aiTopicClient;
        this.objectMapper = objectMapper;

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(properties.connectTimeout());
        requestFactory.setReadTimeout(properties.readTimeout());
        this.restClient = RestClient.builder()
                .baseUrl(properties.baseUrl().toString())
                .defaultHeader(AiTopicClient.INTERNAL_API_KEY_HEADER, properties.internalApiKey())
                .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                .requestFactory(requestFactory)
                .build();
    }

    @Override
    public DiaryGenerationResult generate(Diary diary) {
        return generate(diary, 0);
    }

    @Override
    public DiaryGenerationResult generate(Diary diary, int generationAttempt) {
        Integer callRoomId = diary.getCallRoom().getId();
        Integer childId = diary.getCallRoom().getChild().getId();
        String requestId = "diary-" + diary.getId()
                + "-attempt-" + generationAttempt
                + "-" + UUID.randomUUID();

        List<TranscriptUtterance> transcript = regenerationSourceStore.findOrCreate(diary).stream()
                .map(item -> new TranscriptUtterance(item.utteranceIndex(), item.speaker(), item.text()))
                .toList();
        if (transcript.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST, "No STT transcript exists for diary generation");
        }

        DiaryGenerateRequest request = new DiaryGenerateRequest(
                "1.0",
                requestId,
                callRoomId,
                childId,
                childAge(diary),
                transcript,
                selectedTopics(callRoomId, childId),
                blankToNull(diary.getMemoContent()),
                "ko-KR",
                generationAttempt,
                regenerationSourceStore.findGeneratedBodies(diary.getId())
        );

        try {
            DiaryGenerateResponse response = restClient.post()
                    .uri(GENERATE_PATH)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(request)
                    .retrieve()
                    .body(DiaryGenerateResponse.class);
            if (!isValid(response, requestId)) {
                throw unavailable();
            }
            log.info(
                    "event=diary_ai_generation_completed requestId={} callRoomId={} latencyMs={} fallbackUsed={}",
                    requestId,
                    callRoomId,
                    response.data().latencyMs(),
                    response.data().fallbackUsed()
            );
            regenerationSourceStore.refresh(diary.getId());
            regenerationSourceStore.saveGeneratedBody(diary.getId(), response.data().body());
            return new DiaryGenerationResult(response.data().body());
        } catch (RestClientResponseException exception) {
            if (hasErrorCode(exception, DiaryFailureCode.INSUFFICIENT_CHILD_SPEECH.name())) {
                throw new DiaryGenerationException(DiaryFailureCode.INSUFFICIENT_CHILD_SPEECH);
            }
            logFailure(requestId, callRoomId, exception);
            throw unavailable();
        } catch (RestClientException exception) {
            logFailure(requestId, callRoomId, exception);
            throw unavailable();
        }
    }

    private boolean hasErrorCode(RestClientResponseException exception, String expectedCode) {
        if (exception.getStatusCode().value() != 422) {
            return false;
        }
        try {
            AiErrorResponse response = objectMapper.readValue(
                    exception.getResponseBodyAsString(),
                    AiErrorResponse.class
            );
            return response != null
                    && response.detail() != null
                    && expectedCode.equals(response.detail().code());
        } catch (RuntimeException parseException) {
            return false;
        }
    }

    private void logFailure(String requestId, Integer callRoomId, RestClientException exception) {
        log.warn(
                "event=diary_ai_generation_failed requestId={} callRoomId={} errorType={}",
                requestId,
                callRoomId,
                exception.getClass().getSimpleName()
        );
    }

    /** AI 응답 검증 */
    private boolean isValid(DiaryGenerateResponse response, String requestId) {
        if (response == null
                || !response.success()
                || response.data() == null
                || !requestId.equals(response.data().requestId())
                || response.data().body() == null
                || response.data().body().isBlank()) {
            return false;
        }
        return response.data().body().codePointCount(0, response.data().body().length())
                <= MAX_BODY_CHARACTERS;
    }

    private List<SelectedTopic> selectedTopics(Integer callRoomId, Integer childId) {
        AiTopicClient.TopicSessionSnapshot snapshot = aiTopicClient.getSnapshot(callRoomId, childId);
        if (snapshot.topics() == null) {
            return List.of();
        }
        return snapshot.topics().stream()
                .filter(topic -> topic.realtimeDecisionCounts() != null)
                .filter(topic -> topic.realtimeDecisionCounts().getOrDefault("CONTINUE", 0) > 0)
                .limit(20)
                .map(topic -> new SelectedTopic(
                        topic.topicKey(),
                        topic.topicName(),
                        "CONTINUE",
                        topic.evidenceUtteranceIndexes() == null
                                ? List.of()
                                : List.copyOf(topic.evidenceUtteranceIndexes())
                ))
                .toList();
    }

    private Integer childAge(Diary diary) {
        if (diary.getCallRoom().getChild().getBirthDate() == null) {
            return null;
        }
        int age = Period.between(
                diary.getCallRoom().getChild().getBirthDate(),
                diary.getDiaryDate()
        ).getYears();
        if (age < 3 || age > 13) {
            return null;
        }
        return age;
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }

    private BusinessException unavailable() {
        return new BusinessException(ErrorCode.AI_SERVICE_UNAVAILABLE);
    }

    private record DiaryGenerateRequest(
            String schemaVersion,
            String requestId,
            Integer callRoomId,
            Integer childId,
            Integer childAge,
            List<TranscriptUtterance> transcript,
            List<SelectedTopic> selectedTopics,
            String parentMemo,
            String language,
            int generationAttempt,
            List<String> previousBodies
    ) {
    }

    private record TranscriptUtterance(
            Integer utteranceIndex,
            String speaker,
            String text
    ) {
    }

    private record SelectedTopic(
            String topicKey,
            String topicName,
            String decision,
            List<Integer> evidenceUtteranceIndexes
    ) {
    }

    private record DiaryGenerateResponse(
            boolean success,
            DiaryGenerateData data,
            Object error
    ) {
    }

    private record AiErrorResponse(AiErrorDetail detail) {
    }

    private record AiErrorDetail(String code, String message) {
    }

    private record DiaryGenerateData(
            String requestId,
            String body,
            String modelName,
            String modelRevision,
            String promptVersion,
            String safetyStatus,
            boolean fallbackUsed,
            int injectionSignalsDetected,
            int groundingFilteredClauseCount,
            int latencyMs,
            int characterCount,
            int gridCapacity
    ) {
    }
}
