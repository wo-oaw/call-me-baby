package com.callmebaby.diary.dto;

import java.time.Instant;

import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.entity.DiaryStatus;

public record DiaryStatusResponse(
        Integer diaryId,
        DiaryStatus diaryStatus,
        Instant requestedAt,
        Instant confirmedAt
) {
    public static DiaryStatusResponse confirmed(Diary diary, Instant confirmedAt) {
        return new DiaryStatusResponse(
                diary.getId(),
                diary.getDiaryStatus(),
                null,
                confirmedAt
        );
    }
}
