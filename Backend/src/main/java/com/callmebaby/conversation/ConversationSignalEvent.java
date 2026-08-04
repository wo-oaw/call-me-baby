package com.callmebaby.conversation;

import java.time.Duration;
import java.time.Instant;

/** 비동기 대화 제안 신호 */
public record ConversationSignalEvent(
        String eventId,
        SignalType type,
        Integer callRoomId,
        Integer childId,
        String suggestionId,
        String topicKey,
        String sourceEventId,
        AiTopicClient.RealtimeDecision decision,
        int attempt,
        Instant availableAt
) {
    /** 신호 값 검증 */
    public ConversationSignalEvent {
        requireText(eventId, "eventId");
        requireText(suggestionId, "suggestionId");
        requireText(topicKey, "topicKey");
        requireText(sourceEventId, "sourceEventId");
        requirePositive(callRoomId, "callRoomId");
        requirePositive(childId, "childId");
        if (type == null || availableAt == null || attempt < 0) {
            throw new IllegalArgumentException("conversation signal state is invalid");
        }
        if (type == SignalType.DECISION && decision == null) {
            throw new IllegalArgumentException("conversation decision is required");
        }
        if (type == SignalType.EXPOSURE && decision != null) {
            throw new IllegalArgumentException("exposure signal must not contain a decision");
        }
    }

    /** 노출 신호 생성 */
    public static ConversationSignalEvent exposure(
            Integer callRoomId,
            Integer childId,
            String suggestionId,
            String topicKey,
            String sourceEventId,
            Instant availableAt
    ) {
        return new ConversationSignalEvent(
                "exposure:" + suggestionId,
                SignalType.EXPOSURE,
                callRoomId,
                childId,
                suggestionId,
                topicKey,
                sourceEventId,
                null,
                0,
                availableAt
        );
    }

    /** 선택 신호 생성 */
    public static ConversationSignalEvent decision(
            Integer callRoomId,
            Integer childId,
            String suggestionId,
            String topicKey,
            String sourceEventId,
            AiTopicClient.RealtimeDecision decision,
            Instant availableAt
    ) {
        return new ConversationSignalEvent(
                "decision:" + suggestionId,
                SignalType.DECISION,
                callRoomId,
                childId,
                suggestionId,
                topicKey,
                sourceEventId,
                decision,
                0,
                availableAt
        );
    }

    /** 다음 재시도 신호 생성 */
    public ConversationSignalEvent nextAttempt(Duration baseBackoff, Instant now) {
        long multiplier = 1L << Math.min(attempt, 10);
        return new ConversationSignalEvent(
                eventId,
                type,
                callRoomId,
                childId,
                suggestionId,
                topicKey,
                sourceEventId,
                decision,
                attempt + 1,
                now.plus(baseBackoff.multipliedBy(multiplier))
        );
    }

    /** 양수 식별자 검증 */
    private static void requirePositive(Integer value, String fieldName) {
        if (value == null || value < 1) {
            throw new IllegalArgumentException(fieldName + " must be positive");
        }
    }

    /** 필수 문자열 검증 */
    private static void requireText(String value, String fieldName) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(fieldName + " must not be blank");
        }
    }

    /** 신호 종류 */
    public enum SignalType {
        EXPOSURE,
        DECISION
    }
}
