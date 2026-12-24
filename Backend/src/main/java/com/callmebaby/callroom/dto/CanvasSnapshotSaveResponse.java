package com.callmebaby.callroom.dto;

import java.time.Instant;

public record CanvasSnapshotSaveResponse(
        Integer callRoomId,
        Integer version,
        Instant savedAt
) {
}
