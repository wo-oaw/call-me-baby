package com.callmebaby.callroom.config;

import java.net.URI;
import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.stt-agent-manager")
public record SttAgentManagerProperties(
        boolean enabled,
        URI baseUrl,
        String internalApiKey,
        Duration connectTimeout,
        Duration readTimeout
) {
    public SttAgentManagerProperties {
        if (enabled) {
            if (baseUrl == null || !baseUrl.isAbsolute()) {
                throw new IllegalArgumentException("STT Agent Manager base URL must be absolute");
            }
            requireSecret(internalApiKey, "STT Agent Manager internal API key");
            requirePositive(connectTimeout, "STT Agent Manager connect timeout");
            requirePositive(readTimeout, "STT Agent Manager read timeout");
        }
    }

    private static void requireSecret(String value, String fieldName) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(fieldName + " must not be blank");
        }
    }

    private static void requirePositive(Duration value, String fieldName) {
        if (value == null || value.isZero() || value.isNegative()) {
            throw new IllegalArgumentException(fieldName + " must be positive");
        }
    }
}
