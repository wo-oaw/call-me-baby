package com.callmebaby.diary.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record MemoRequest(
        @NotNull
        @Size(max = 320)
        String memoContent
) {
}
