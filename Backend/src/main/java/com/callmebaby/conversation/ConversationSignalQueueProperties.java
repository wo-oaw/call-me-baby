package com.callmebaby.conversation;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** 대화 제안 신호 큐 설정 */
@ConfigurationProperties(prefix = "app.conversation-signal-queue")
public record ConversationSignalQueueProperties(
        boolean enabled,
        Duration pollDelay,
        Duration retryBackoff,
        int batchSize,
        int maxAttempts,
        long deadLetterMaxLength
) {
    /** 큐 설정 검증 */
    public ConversationSignalQueueProperties {
        requirePositive(pollDelay, "conversation signal poll delay");
        requirePositive(retryBackoff, "conversation signal retry backoff");
        if (batchSize < 1) {
            throw new IllegalArgumentException("conversation signal batch size must be positive");
        }
        if (maxAttempts < 1) {
            throw new IllegalArgumentException("conversation signal max attempts must be positive");
        }
        if (deadLetterMaxLength < 1) {
            throw new IllegalArgumentException(
                    "conversation signal dead letter max length must be positive"
            );
        }
    }

    /** 양수 시간 검증 */
    private static void requirePositive(Duration value, String fieldName) {
        if (value == null || value.isZero() || value.isNegative()) {
            throw new IllegalArgumentException(fieldName + " must be positive");
        }
    }
}
