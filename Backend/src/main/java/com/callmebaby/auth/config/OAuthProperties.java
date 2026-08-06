package com.callmebaby.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.oauth")
public record OAuthProperties(
        String frontendCallbackUri,
        long stateExpirationSeconds,
        long loginCodeExpirationSeconds,
        boolean forceReauthentication
) {
    public OAuthProperties {
        if (frontendCallbackUri == null || frontendCallbackUri.isBlank()) {
            throw new IllegalArgumentException("OAuth frontend callback URI must not be blank");
        }
        if (stateExpirationSeconds <= 0) {
            throw new IllegalArgumentException("OAuth state expiration must be positive");
        }
        if (loginCodeExpirationSeconds <= 0) {
            throw new IllegalArgumentException("OAuth login code expiration must be positive");
        }
    }
}
