package com.callmebaby.callroom.dto;

import java.time.Instant;

public record DrawingResponse(
        Integer callRoomId,
        String drawingObjectKey,
        String drawingUrl,
        Instant confirmedAt
) {
}
