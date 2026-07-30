package com.callmebaby.diary.dto;

import java.time.LocalDate;

import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.entity.DiaryStatus;

public record DiarySummaryResponse(
        Integer id,
        Integer callRoomId,
        LocalDate diaryDate,
        String title,
        String body,
        DiaryStatus diaryStatus,
        String drawingUrl,
        boolean hasMemo
) {
    public static DiarySummaryResponse from(Diary diary) {
        return from(diary, null);
    }

    public static DiarySummaryResponse from(Diary diary, String drawingUrl) {
        return new DiarySummaryResponse(
                diary.getId(),
                diary.getCallRoom().getId(),
                diary.getDiaryDate(),
                diary.getTitle(),
                diary.getBody(),
                diary.getDiaryStatus(),
                drawingUrl,
                diary.hasMemo()
        );
    }
}
