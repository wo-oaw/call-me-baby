package com.callmebaby.diary.dto;

import com.callmebaby.diary.entity.Diary;

public record MemoResponse(
        Integer diaryId,
        String memoContent
) {
    public static MemoResponse from(Diary diary) {
        return new MemoResponse(diary.getId(), diary.getMemoContent());
    }
}
