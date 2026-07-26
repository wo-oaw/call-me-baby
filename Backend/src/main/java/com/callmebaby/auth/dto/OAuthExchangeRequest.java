package com.callmebaby.auth.dto;

import jakarta.validation.constraints.NotBlank;

public record OAuthExchangeRequest(
        @NotBlank String loginCode,
        Boolean termsAgreed
) {
    public boolean isTermsAgreed() {
        return Boolean.TRUE.equals(termsAgreed);
    }
}
