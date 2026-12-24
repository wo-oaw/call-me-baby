package com.callmebaby.auth.dto;

public record IssuedToken(
        TokenResponse tokenResponse,
        String refreshToken
) {
}
