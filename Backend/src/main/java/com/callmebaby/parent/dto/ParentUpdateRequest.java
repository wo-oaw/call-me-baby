package com.callmebaby.parent.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ParentUpdateRequest(
        @NotBlank
        @Size(max = 100)
        String name
) {
}
