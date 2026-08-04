package com.callmebaby.diary.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.entity.RoomStatus;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.diary.dto.DiaryGenerationResponse;
import com.callmebaby.diary.dto.DiaryStatusResponse;
import com.callmebaby.diary.dto.DiaryUpdateRequest;
import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.entity.DiaryStatus;
import com.callmebaby.diary.entity.DiaryFailureCode;
import com.callmebaby.diary.repository.DiaryRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DiaryCommandService {
    private static final Duration MINIMUM_DIARY_CALL_DURATION = Duration.ofMinutes(1);

    private final DiaryRepository diaryRepository;
    private final CallRoomRepository callRoomRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final DiaryRegenerationSourceStore regenerationSourceStore;
    private final Clock clock;

    @Autowired
    public DiaryCommandService(
            DiaryRepository diaryRepository,
            CallRoomRepository callRoomRepository,
            ApplicationEventPublisher eventPublisher,
            DiaryRegenerationSourceStore regenerationSourceStore
    ) {
        this(diaryRepository, callRoomRepository, eventPublisher, regenerationSourceStore, Clock.systemUTC());
    }

    DiaryCommandService(
            DiaryRepository diaryRepository,
            CallRoomRepository callRoomRepository,
            ApplicationEventPublisher eventPublisher,
            DiaryRegenerationSourceStore regenerationSourceStore,
            Clock clock
    ) {
        this.diaryRepository = diaryRepository;
        this.callRoomRepository = callRoomRepository;
        this.eventPublisher = eventPublisher;
        this.regenerationSourceStore = regenerationSourceStore;
        this.clock = clock;
    }

    @Transactional
    public DiaryGenerationResponse requestDiaryGeneration(
            Integer parentId,
            Integer callRoomId,
            String memoContent
    ) {
        CallRoom callRoom = callRoomRepository.findByIdAndChild_Parent_IdForUpdate(callRoomId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        validateEnded(callRoom);
        validateMinimumCallDuration(callRoom);

        Instant requestedAt = clock.instant();
        Diary diary = diaryRepository.findByCallRoom_IdForUpdate(callRoomId)
                .orElseGet(() -> Diary.create(callRoom, diaryDate(requestedAt)));
        if (diary.getDiaryStatus() != DiaryStatus.PENDING) {
            throw new BusinessException(ErrorCode.DUPLICATE_RESOURCE);
        }

        if (memoContent != null) {
            diary.saveMemo(memoContent);
        }

        diaryRepository.saveAndFlush(diary);
        eventPublisher.publishEvent(new DiaryGenerationRequestedEvent(diary.getId()));

        return DiaryGenerationResponse.of(diary, requestedAt);
    }

    @Transactional
    public DiaryGenerationResponse retryDiaryGeneration(Integer parentId, Integer diaryId) {
        Diary diary = diaryRepository.findByIdAndCallRoom_Child_Parent_Id(diaryId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (diary.getDiaryStatus() != DiaryStatus.FAILED) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        Instant requestedAt = clock.instant();
        diary.retry();
        diaryRepository.saveAndFlush(diary);
        eventPublisher.publishEvent(new DiaryGenerationRequestedEvent(diary.getId()));
        return DiaryGenerationResponse.of(diary, requestedAt);
    }

    @Transactional
    public DiaryGenerationResponse regenerateDiary(Integer parentId, Integer diaryId) {
        Diary diary = diaryRepository.findByIdAndCallRoom_Child_Parent_Id(diaryId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (diary.getDiaryStatus() != DiaryStatus.COMPLETED) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        DiaryRegenerationSourceStore.RegenerationClaim claim =
                regenerationSourceStore.claimWithAttempt(diaryId);
        switch (claim.result()) {
            case CLAIMED -> {
                // Continue with the state transition below.
            }
            case LIMIT_EXCEEDED -> throw new BusinessException(ErrorCode.DIARY_REGENERATION_LIMIT_EXCEEDED);
            case SOURCE_EXPIRED -> throw new BusinessException(ErrorCode.DIARY_REGENERATION_EXPIRED);
        }

        Instant requestedAt = clock.instant();
        diary.retry();
        diaryRepository.saveAndFlush(diary);
        eventPublisher.publishEvent(new DiaryGenerationRequestedEvent(diary.getId(), claim.attempt()));
        return DiaryGenerationResponse.of(diary, requestedAt);
    }

    @Transactional
    public DiaryStatusResponse confirmDiary(Integer parentId, Integer diaryId) {
        Diary diary = diaryRepository.findByIdAndCallRoom_Child_Parent_Id(diaryId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (diary.getDiaryStatus() != DiaryStatus.COMPLETED) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        Instant confirmedAt = clock.instant();
        diary.confirm();
        return DiaryStatusResponse.confirmed(diary, confirmedAt);
    }

    @Transactional
    public void updateDiary(Integer parentId, Integer diaryId, DiaryUpdateRequest request) {
        Diary diary = diaryRepository.findByIdAndCallRoom_Child_Parent_Id(diaryId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        boolean isInsufficientSpeechFailure = diary.getDiaryStatus() == DiaryStatus.FAILED
                && diary.getFailureCode() == DiaryFailureCode.INSUFFICIENT_CHILD_SPEECH;
        if (diary.getDiaryStatus() != DiaryStatus.COMPLETED
                && diary.getDiaryStatus() != DiaryStatus.CONFIRMED
                && !isInsufficientSpeechFailure) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }
        if (request.body() == null || request.body().isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST, "body must contain a value");
        }

        String body = normalize(request.body());
        if (isInsufficientSpeechFailure) {
            diary.complete(body);
            return;
        }
        diary.updateBody(body);
    }

    @Transactional
    public void deleteDiary(Integer parentId, Integer diaryId) {
        Diary diary = diaryRepository.findByIdAndCallRoom_Child_Parent_Id(diaryId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        diaryRepository.delete(diary);
    }

    private void validateEnded(CallRoom callRoom) {
        if (callRoom.getRoomStatus() != RoomStatus.ENDED) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }
    }

    private void validateMinimumCallDuration(CallRoom callRoom) {
        Instant startedAt = callRoom.getStartedAt();
        Instant endedAt = callRoom.getEndedAt();
        if (startedAt == null
                || endedAt == null
                || endedAt.isBefore(startedAt)
                || Duration.between(startedAt, endedAt).compareTo(MINIMUM_DIARY_CALL_DURATION) < 0) {
            throw new BusinessException(ErrorCode.CALL_TOO_SHORT);
        }
    }

    private LocalDate diaryDate(Instant instant) {
        return instant.atZone(ZoneOffset.UTC).toLocalDate();
    }

    private String normalize(String value) {
        return value == null ? null : value.trim();
    }
}
