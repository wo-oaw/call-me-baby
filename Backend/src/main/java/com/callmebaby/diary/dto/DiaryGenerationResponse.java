package com.callmebaby.diary.dto;

import java.time.Instant;

import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.entity.DiaryStatus;

public record DiaryGenerationResponse(
        Integer diaryId,
        Integer callRoomId,
        DiaryStatus diaryStatus,
        Instant requestedAt
) {
    public static DiaryGenerationResponse of(Diary diary, Instant requestedAt) {
        return new DiaryGenerationResponse(
                diary.getId(),
                diary.getCallRoom().getId(),
                diary.getDiaryStatus(),
                requestedAt
        );
    }
}
