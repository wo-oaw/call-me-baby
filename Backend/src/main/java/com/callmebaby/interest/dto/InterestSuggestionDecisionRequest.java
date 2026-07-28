package com.callmebaby.interest.dto;

import jakarta.validation.constraints.NotNull;

public record InterestSuggestionDecisionRequest(
        @NotNull InterestSuggestionDecision decision
) {
}
