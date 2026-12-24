package com.callmebaby.callroom.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ConfirmDrawingRequest(
        @NotBlank
        @Size(max = 500)
        String objectKey,

        @NotBlank
        String contentType
) {
}
