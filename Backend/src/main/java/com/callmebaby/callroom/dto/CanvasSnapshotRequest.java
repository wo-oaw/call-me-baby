package com.callmebaby.callroom.dto;

import java.util.List;
import java.util.Map;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record CanvasSnapshotRequest(
        @NotNull(message = "version is required")
        @Positive(message = "version must be positive")
        Integer version,

        @NotNull(message = "width is required")
        @Positive(message = "width must be positive")
        Integer width,

        @NotNull(message = "height is required")
        @Positive(message = "height must be positive")
        Integer height,

        @NotNull(message = "objects is required")
        List<Map<String, Object>> objects
) {
}
