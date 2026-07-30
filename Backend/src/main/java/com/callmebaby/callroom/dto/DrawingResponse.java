package com.callmebaby.callroom.dto;

import java.time.Instant;
import java.time.LocalDate;

public record DrawingResponse(
        Integer diaryId,
        Integer callRoomId,
        Integer childId,
        LocalDate diaryDate,
        String drawingObjectKey,
        String drawingUrl,
        Instant confirmedAt
) {
}
