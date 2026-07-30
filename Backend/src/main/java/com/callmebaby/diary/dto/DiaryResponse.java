package com.callmebaby.diary.dto;

import java.time.LocalDate;

import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.entity.DiaryStatus;

public record DiaryResponse(
        Integer id,
        Integer callRoomId,
        Integer childId,
        LocalDate diaryDate,
        String title,
        String body,
        DiaryStatus diaryStatus,
        String drawingUrl,
        boolean hasMemo
) {
    public static DiaryResponse from(Diary diary) {
        return from(diary, null);
    }

    public static DiaryResponse from(Diary diary, String drawingUrl) {
        return new DiaryResponse(
                diary.getId(),
                diary.getCallRoom().getId(),
                diary.getCallRoom().getChild().getId(),
                diary.getDiaryDate(),
                diary.getTitle(),
                diary.getBody(),
                diary.getDiaryStatus(),
                drawingUrl,
                diary.hasMemo()
        );
    }
}
