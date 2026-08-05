package com.callmebaby.callroom.service;

import java.time.Duration;
import java.time.Instant;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.entity.RoomStatus;

/**
 * Defines the minimum duration required before a call can produce a final
 * drawing or a diary.
 */
public final class CallRoomDurationPolicy {
    public static final Duration MINIMUM_DIARY_CALL_DURATION = Duration.ofMinutes(1);

    private CallRoomDurationPolicy() {
    }

    public static boolean meetsMinimumDuration(CallRoom callRoom, Instant referenceTime) {
        if (callRoom == null || callRoom.getStartedAt() == null) {
            return false;
        }

        Instant endedAt = callRoom.getEndedAt();
        if (callRoom.getRoomStatus() == RoomStatus.ENDED && endedAt == null) {
            return false;
        }
        if (callRoom.getRoomStatus() == RoomStatus.ACTIVE && endedAt != null) {
            return false;
        }

        Instant effectiveEnd = endedAt == null ? referenceTime : endedAt;
        if (effectiveEnd == null || effectiveEnd.isBefore(callRoom.getStartedAt())) {
            return false;
        }

        return Duration.between(callRoom.getStartedAt(), effectiveEnd)
                .compareTo(MINIMUM_DIARY_CALL_DURATION) >= 0;
    }
}
