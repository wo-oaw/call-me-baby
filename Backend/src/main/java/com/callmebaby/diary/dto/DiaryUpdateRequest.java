package com.callmebaby.diary.dto;

import static com.callmebaby.diary.entity.Diary.BODY_MAX_LENGTH;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record DiaryUpdateRequest(
        @NotBlank(message = "body must not be blank")
        @Size(max = BODY_MAX_LENGTH)
        String body
) {
}
