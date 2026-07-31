package com.callmebaby.diary.config;

import java.net.URI;
import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.diary-ai")
public record DiaryAiProperties(
        boolean enabled,
        URI baseUrl,
        String internalApiKey,
        Duration connectTimeout,
        Duration readTimeout
) {
    public DiaryAiProperties {
        if (enabled) {
            if (baseUrl == null || !baseUrl.isAbsolute()) {
                throw new IllegalArgumentException("Diary AI base URL must be absolute");
            }
            requireSecret(internalApiKey, "Diary AI internal API key");
            requirePositive(connectTimeout, "Diary AI connect timeout");
            requirePositive(readTimeout, "Diary AI read timeout");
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
