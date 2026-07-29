package com.callmebaby.callroom.dto;

import java.time.Instant;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.entity.RoomStatus;

public record CallRoomResponse(
        Integer callRoomId,
        ChildSummary child,
        RoomStatus roomStatus,
        Instant startedAt,
        Instant endedAt,
        Participants participants
) {
    public static CallRoomResponse from(CallRoom callRoom) {
        return new CallRoomResponse(
                callRoom.getId(),
                new ChildSummary(
                        callRoom.getChild().getId(),
                        callRoom.getChild().getName(),
                        callRoom.getChild().getProfileImageKey()
                ),
                callRoom.getRoomStatus(),
                callRoom.getStartedAt(),
                callRoom.getEndedAt(),
                new Participants(false, false)
        );
    }

    public record ChildSummary(Integer id, String name, String profileImageUrl) {
    }

    public record Participants(boolean parentConnected, boolean childConnected) {
    }
}
