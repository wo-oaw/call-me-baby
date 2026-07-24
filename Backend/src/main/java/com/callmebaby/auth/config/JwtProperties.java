package com.callmebaby.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.jwt")
public record JwtProperties(
        String secret,
        String issuer,
        long accessTokenExpirationSeconds
) {
    public JwtProperties {
        secret = secret == null ? "" : secret;
        issuer = issuer == null ? "" : issuer;
        if (accessTokenExpirationSeconds <= 0) {
            throw new IllegalArgumentException("JWT access token expiration must be positive");
        }
    }
}
