package com.callmebaby.diary.service;

import java.util.List;

import com.callmebaby.callroom.service.CallRoomRedisService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.conversation.SttTranscriptStore;
import com.callmebaby.diary.entity.Diary;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/**
 * Keeps the exact STT input used for diary generation temporarily for regeneration.
 * Raw transcript data is never exposed through the public API or written to the database.
 */
@Service
public class DiaryRegenerationSourceStore {
    private final CallRoomRedisService redisService;
    private final SttTranscriptStore sttTranscriptStore;
    private final ObjectMapper objectMapper;

    public DiaryRegenerationSourceStore(
            CallRoomRedisService redisService,
            SttTranscriptStore sttTranscriptStore,
            ObjectMapper objectMapper
    ) {
        this.redisService = redisService;
        this.sttTranscriptStore = sttTranscriptStore;
        this.objectMapper = objectMapper;
    }

    public List<SttTranscriptStore.SttTranscriptEvent> findOrCreate(Diary diary) {
        return redisService.findDiaryRegenerationSource(diary.getId())
                .map(this::deserialize)
                .orElseGet(() -> create(diary));
    }

    public ClaimResult claim(Integer diaryId) {
        return claimWithAttempt(diaryId).result();
    }

    public RegenerationClaim claimWithAttempt(Integer diaryId) {
        CallRoomRedisService.DiaryRegenerationClaimResult claim =
                redisService.claimDiaryRegenerationWithAttempt(diaryId);
        return new RegenerationClaim(
                switch (claim.claim()) {
                    case CLAIMED -> ClaimResult.CLAIMED;
                    case LIMIT_EXCEEDED -> ClaimResult.LIMIT_EXCEEDED;
                    case SOURCE_EXPIRED -> ClaimResult.SOURCE_EXPIRED;
                },
                claim.attempt()
        );
    }

    public int getRemainingAttempts(Integer diaryId) {
        return redisService.getRemainingDiaryRegenerationAttempts(diaryId);
    }

    public List<String> findGeneratedBodies(Integer diaryId) {
        return redisService.findDiaryRegenerationBodies(diaryId);
    }

    public void saveGeneratedBody(Integer diaryId, String body) {
        redisService.saveDiaryRegenerationBody(diaryId, body);
    }

    public void refresh(Integer diaryId) {
        redisService.refreshDiaryRegenerationSource(diaryId);
    }

    private List<SttTranscriptStore.SttTranscriptEvent> create(Diary diary) {
        List<SttTranscriptStore.SttTranscriptEvent> transcript =
                sttTranscriptStore.findTranscript(diary.getCallRoom().getId());
        if (transcript.isEmpty()) {
            throw new BusinessException(
                    ErrorCode.INVALID_REQUEST,
                    "No STT transcript exists for diary generation"
            );
        }

        try {
            redisService.saveDiaryRegenerationSource(
                    diary.getId(),
                    objectMapper.writeValueAsString(new Source(transcript))
            );
            return transcript;
        } catch (BusinessException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new BusinessException(
                    ErrorCode.INTERNAL_SERVER_ERROR,
                    "Diary regeneration source storage is invalid"
            );
        }
    }

    private List<SttTranscriptStore.SttTranscriptEvent> deserialize(String payload) {
        try {
            Source source = objectMapper.readValue(payload, Source.class);
            if (source == null || source.transcript() == null || source.transcript().isEmpty()) {
                throw storageFailure();
            }
            return List.copyOf(source.transcript());
        } catch (BusinessException exception) {
            throw exception;
        } catch (Exception exception) {
            throw storageFailure();
        }
    }

    private BusinessException storageFailure() {
        return new BusinessException(
                ErrorCode.INTERNAL_SERVER_ERROR,
                "Diary regeneration source storage is invalid"
        );
    }

    public enum ClaimResult {
        CLAIMED,
        LIMIT_EXCEEDED,
        SOURCE_EXPIRED
    }

    public record RegenerationClaim(ClaimResult result, int attempt) {
    }

    private record Source(List<SttTranscriptStore.SttTranscriptEvent> transcript) {
    }
}
