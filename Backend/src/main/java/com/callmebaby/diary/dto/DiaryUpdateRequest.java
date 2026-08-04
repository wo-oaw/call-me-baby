package com.callmebaby.diary.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record DiaryUpdateRequest(
        @NotBlank(message = "body must not be blank")
        @Size(max = 378)
        String body
) {
}
