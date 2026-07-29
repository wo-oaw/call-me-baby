package com.callmebaby.callroom.dto;

import java.time.Instant;

import com.callmebaby.callroom.entity.RoomStatus;

public record CallRoomStatusResponse(
        Integer callRoomId,
        RoomStatus roomStatus,
        Instant endedAt
) {
}
