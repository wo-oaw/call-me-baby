package com.callmebaby.interest.dto;

import java.util.List;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

/** 통화 후 관심사 후보 결정 요청 */
public record PostCallInterestDecisionRequest(
        @NotNull
        @Size(max = 5)
        List<@Positive Integer> selectedInterestIds
) {
}
