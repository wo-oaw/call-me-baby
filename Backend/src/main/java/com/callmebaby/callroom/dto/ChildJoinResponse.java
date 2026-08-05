package com.callmebaby.callroom.dto;

import java.time.Instant;

import com.callmebaby.callroom.entity.ParticipantRole;

public record ChildJoinResponse(
        Integer callRoomId,
        String guestSessionToken,
        String livekitToken,
        String livekitUrl,
        ParticipantRole participantRole,
        Instant expiresAt,
        Instant startedAt,
        Instant endedAt,
        long elapsedSeconds,
        Instant serverNow
) {
}
