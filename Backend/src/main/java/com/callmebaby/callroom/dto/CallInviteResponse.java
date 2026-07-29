package com.callmebaby.callroom.dto;

import java.time.Instant;

import com.callmebaby.callroom.entity.RoomStatus;

public record CallInviteResponse(
        boolean valid,
        Integer callRoomId,
        CallRoomResponse.ChildSummary child,
        RoomStatus roomStatus,
        Instant expiresAt
) {
}
