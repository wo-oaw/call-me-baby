package com.callmebaby.diary.dto;

import java.time.LocalDate;
import java.time.Duration;
import java.time.Instant;

import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.entity.DiaryFailureCode;
import com.callmebaby.diary.entity.DiaryStatus;

public record DiaryResponse(
        Integer id,
        Integer callRoomId,
        Integer childId,
        String childName,
        String childProfileImageKey,
        LocalDate diaryDate,
        String body,
        DiaryStatus diaryStatus,
        DiaryFailureCode failureCode,
        String drawingUrl,
        boolean hasMemo,
        Instant callStartedAt,
        Instant callEndedAt,
        Long callDurationSeconds,
        String memoContent,
        int remainingRegenerationAttempts
) {
    public static DiaryResponse from(
            Diary diary,
            String drawingUrl,
            int remainingRegenerationAttempts
    ) {
        return new DiaryResponse(
                diary.getId(),
                diary.getCallRoom().getId(),
                diary.getCallRoom().getChild().getId(),
                diary.getCallRoom().getChild().getName(),
                diary.getCallRoom().getChild().getProfileImageKey(),
                diary.getDiaryDate(),
                diary.getBody(),
                diary.getDiaryStatus(),
                diary.getFailureCode(),
                drawingUrl,
                diary.hasMemo(),
                diary.getCallRoom().getStartedAt(),
                diary.getCallRoom().getEndedAt(),
                callDurationSeconds(diary),
                diary.getMemoContent(),
                remainingRegenerationAttempts
        );
    }

    private static Long callDurationSeconds(Diary diary) {
        Instant startedAt = diary.getCallRoom().getStartedAt();
        Instant endedAt = diary.getCallRoom().getEndedAt();
        if (startedAt == null || endedAt == null) {
            return null;
        }
        return Duration.between(startedAt, endedAt).getSeconds();
    }
}
