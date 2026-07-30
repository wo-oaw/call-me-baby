package com.callmebaby.callroom.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record DrawingUploadUrlRequest(
        @NotBlank
        @Size(max = 255)
        String fileName,

        @NotBlank
        String contentType,

        @NotNull
        @Positive
        Long contentLength
) {
}
