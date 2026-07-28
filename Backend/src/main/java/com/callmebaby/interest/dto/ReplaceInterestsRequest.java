package com.callmebaby.interest.dto;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record ReplaceInterestsRequest(
        @NotNull
        List<@Valid @NotNull @Positive Integer> interestIds
) {
}
