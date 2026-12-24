package com.callmebaby.callroom.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public record CanvasSnapshotResponse(
        Integer callRoomId,
        Integer version,
        Integer width,
        Integer height,
        List<Map<String, Object>> objects,
        Instant savedAt
) {
}
