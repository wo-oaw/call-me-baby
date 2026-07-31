package com.callmebaby.diary.service;

import java.time.Period;
import java.util.List;
import java.util.concurrent.TimeUnit;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.conversation.AiTopicClient;
import com.callmebaby.conversation.CallTranscriptStore;
import com.callmebaby.diary.entity.Diary;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** 그림일기 AI 내부 API 호출 */
public class DiaryAiClient implements DiaryGenerator {
    public static final String INTERNAL_API_KEY_HEADER = "X-Internal-Api-Key";
    private static final String GENERATE_PATH = "/internal/ai/diaries/generate";
    private static final int MAX_BODY_CHARACTERS = 320;

    private final Logger log = LoggerFactory.getLogger(DiaryAiClient.class);
    private final RestClient restClient;
    private final CallTranscriptStore transcriptStore;
    private final AiTopicClient aiTopicClient;

    public DiaryAiClient(
            RestClient restClient,
            CallTranscriptStore transcriptStore,
            AiTopicClient aiTopicClient
    ) {
        this.restClient = restClient;
        this.transcriptStore = transcriptStore;
        this.aiTopicClient = aiTopicClient;
    }

    /** 그림일기 생성 요청 */
    @Override
    public DiaryGenerationResult generate(Diary diary) {
        Integer callRoomId = diary.getCallRoom().getId();
        Integer childId = diary.getCallRoom().getChild().getId();
        String requestId = "diary-" + callRoomId;
        List<CallTranscriptStore.Utterance> utterances = transcriptStore.findAll(callRoomId);
        if (utterances.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST, "Call transcript is empty");
        }

        List<AiTopicClient.SelectedTopic> selectedTopics =
                aiTopicClient.getSelectedTopics(callRoomId, childId);
        DiaryAiRequest request = new DiaryAiRequest(
                "1.0",
                requestId,
                callRoomId,
                childId,
                childAge(diary),
                utterances.stream()
                        .map(utterance -> new TranscriptUtterance(
                                utterance.utteranceIndex(),
                                utterance.speaker().name(),
                                utterance.text()
                        ))
                        .toList(),
                selectedTopics.stream()
                        .map(topic -> new SelectedTopic(
                                topic.topicKey(),
                                topic.topicName(),
                                "CONTINUE",
                                topic.evidenceUtteranceIndexes()
                        ))
                        .toList(),
                diary.getMemoContent(),
                "ko-KR"
        );

        long startedAt = System.nanoTime();
        try {
            DiaryAiResponse response = restClient.post()
                    .uri(GENERATE_PATH)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(request)
                    .retrieve()
                    .body(DiaryAiResponse.class);
            if (!isValid(response, requestId)) {
                throw unavailable();
            }
            log.info(
                    "event=diary_ai_request_completed requestId={} callRoomId={} childId={} durationMs={}",
                    requestId,
                    callRoomId,
                    childId,
                    TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt)
            );
            return new DiaryGenerationResult(response.data().body());
        } catch (BusinessException exception) {
            throw exception;
        } catch (RestClientException exception) {
            log.warn(
                    "event=diary_ai_request_failed requestId={} callRoomId={} childId={} durationMs={} errorType={}",
                    requestId,
                    callRoomId,
                    childId,
                    TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt),
                    exception.getClass().getSimpleName()
            );
            throw unavailable();
        }
    }

    private Integer childAge(Diary diary) {
        // 아동 만 나이 계산
        int age = Period.between(
                diary.getCallRoom().getChild().getBirthDate(),
                diary.getDiaryDate()
        ).getYears();
        return age >= 3 && age <= 13 ? age : null;
    }

    private boolean isValid(DiaryAiResponse response, String requestId) {
        // AI 응답 검증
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

    private BusinessException unavailable() {
        // AI 오류 변환
        return new BusinessException(ErrorCode.AI_SERVICE_UNAVAILABLE);
    }

    public record DiaryAiRequest(
            String schemaVersion,
            String requestId,
            Integer callRoomId,
            Integer childId,
            Integer childAge,
            List<TranscriptUtterance> transcript,
            List<SelectedTopic> selectedTopics,
            String parentMemo,
            String language
    ) {
    }

    public record TranscriptUtterance(
            Integer utteranceIndex,
            String speaker,
            String text
    ) {
    }

    public record SelectedTopic(
            String topicKey,
            String topicName,
            String decision,
            List<Integer> evidenceUtteranceIndexes
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record DiaryAiResponse(
            boolean success,
            DiaryAiData data,
            Object error
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record DiaryAiData(
            String requestId,
            String body
    ) {
    }
}
