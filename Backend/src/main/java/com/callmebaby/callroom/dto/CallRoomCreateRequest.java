package com.callmebaby.callroom.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record CallRoomCreateRequest(
        @NotNull(message = "childId는 필수입니다.")
        @Positive(message = "childId는 양수여야 합니다.")
        Integer childId
) {
}
