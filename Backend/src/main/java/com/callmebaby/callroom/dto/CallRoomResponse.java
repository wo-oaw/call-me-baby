package com.callmebaby.callroom.dto;

import java.time.Duration;
import java.time.Instant;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.entity.RoomStatus;

public record CallRoomResponse(
        Integer callRoomId,
        ChildSummary child,
        RoomStatus roomStatus,
        Instant startedAt,
        Instant endedAt,
        long elapsedSeconds,
        Instant serverNow,
        Participants participants
) {
    public static CallRoomResponse from(CallRoom callRoom, Instant serverNow) {
        Instant startedAt = callRoom.getStartedAt();
        Instant endedAt = callRoom.getEndedAt();
        return new CallRoomResponse(
                callRoom.getId(),
                new ChildSummary(
                        callRoom.getChild().getId(),
                        callRoom.getChild().getName(),
                        callRoom.getChild().getProfileImageKey()
                ),
                callRoom.getRoomStatus(),
                startedAt,
                endedAt,
                elapsedSeconds(startedAt, endedAt, serverNow),
                serverNow,
                new Participants(false, false)
        );
    }

    private static long elapsedSeconds(Instant startedAt, Instant endedAt, Instant serverNow) {
        if (startedAt == null) {
            return 0;
        }
        Instant effectiveEnd = endedAt == null ? serverNow : endedAt;
        return Math.max(0, Duration.between(startedAt, effectiveEnd).getSeconds());
    }

    public record ChildSummary(Integer id, String name, String profileImageUrl) {
    }

    public record Participants(boolean parentConnected, boolean childConnected) {
    }
}
