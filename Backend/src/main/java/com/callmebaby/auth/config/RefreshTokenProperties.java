package com.callmebaby.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.auth.refresh-token")
public record RefreshTokenProperties(
        long expirationSeconds,
        String cookieName,
        boolean secure,
        String sameSite,
        String cookiePath
) {
    public RefreshTokenProperties {
        if (expirationSeconds <= 0) {
            throw new IllegalArgumentException("Refresh token expiration must be positive");
        }
        if (cookieName == null || cookieName.isBlank()) {
            throw new IllegalArgumentException("Refresh token cookie name must not be blank");
        }
        if (sameSite == null || sameSite.isBlank()) {
            throw new IllegalArgumentException("Refresh token cookie SameSite must not be blank");
        }
        if (cookiePath == null || cookiePath.isBlank()) {
            throw new IllegalArgumentException("Refresh token cookie path must not be blank");
        }
    }
}
