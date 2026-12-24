package com.callmebaby.diary.dto;

import static com.callmebaby.diary.entity.Diary.MEMO_CONTENT_MAX_LENGTH;

import jakarta.validation.constraints.Size;

public record DiaryGenerationRequest(
        @Size(max = MEMO_CONTENT_MAX_LENGTH)
        String memoContent
) {
}
