package com.callmebaby.diary.service;

import java.net.URI;
import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** 그림일기 AI 연동 설정 */
@ConfigurationProperties(prefix = "app.diary-integration")
public record DiaryIntegrationProperties(Ai ai) {

    public DiaryIntegrationProperties {
        if (ai == null) {
            throw new IllegalArgumentException("diary integration properties are required");
        }
    }

    public record Ai(
            URI baseUrl,
            String internalApiKey,
            Duration connectTimeout,
            Duration readTimeout
    ) {
        public Ai {
            if (baseUrl == null || !baseUrl.isAbsolute()) {
                throw new IllegalArgumentException("Diary AI base URL must be absolute");
            }
            if (internalApiKey == null || internalApiKey.length() < 32) {
                throw new IllegalArgumentException("Diary AI internal API key must contain at least 32 characters");
            }
            if (connectTimeout == null || connectTimeout.isZero() || connectTimeout.isNegative()) {
                throw new IllegalArgumentException("Diary AI connect timeout must be positive");
            }
            if (readTimeout == null || readTimeout.isZero() || readTimeout.isNegative()) {
                throw new IllegalArgumentException("Diary AI read timeout must be positive");
            }
        }
    }
}
