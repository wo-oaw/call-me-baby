package com.callmebaby.diary.dto;

import static com.callmebaby.diary.entity.Diary.MEMO_CONTENT_MAX_LENGTH;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record MemoRequest(
        @NotNull
        @Size(max = MEMO_CONTENT_MAX_LENGTH)
        String memoContent
) {
}
