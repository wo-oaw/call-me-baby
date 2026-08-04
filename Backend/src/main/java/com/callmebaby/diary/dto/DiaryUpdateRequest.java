package com.callmebaby.diary.dto;

import jakarta.validation.constraints.NotBlank;

public record DiaryUpdateRequest(
        @NotBlank(message = "body must not be blank")
        String body
) {
}
