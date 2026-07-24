package com.callmebaby.auth.dto;

public record AccessTokenResponse(
        String accessToken,
        long accessTokenExpiresIn
) {
}
