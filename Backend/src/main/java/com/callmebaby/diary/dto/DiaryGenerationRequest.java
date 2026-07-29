package com.callmebaby.diary.dto;

import jakarta.validation.constraints.Size;

public record DiaryGenerationRequest(
        @Size(max = 5000)
        String memoContent
) {
}
