package com.callmebaby.auth.dto;

public record TokenResponse(
        String accessToken,
        long accessTokenExpiresIn,
        long refreshTokenExpiresIn
) {
}
