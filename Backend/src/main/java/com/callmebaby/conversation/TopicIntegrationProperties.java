package com.callmebaby.conversation;

import java.net.URI;
import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** 실시간 토픽 연동에 사용하는 내부 주소와 인증값 */
@ConfigurationProperties(prefix = "app.topic-integration")
public record TopicIntegrationProperties(
        Ai ai,
        Agent agent
) {
    public TopicIntegrationProperties {
        if (ai == null || agent == null) {
            throw new IllegalArgumentException("topic integration properties are required");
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
                throw new IllegalArgumentException("AI base URL must be absolute");
            }
            requireSecret(internalApiKey, "AI internal API key");
            requirePositive(connectTimeout, "AI connect timeout");
            requirePositive(readTimeout, "AI read timeout");
        }
    }

    public record Agent(String internalApiKey) {
        public Agent {
            requireSecret(internalApiKey, "Agent internal API key");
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
