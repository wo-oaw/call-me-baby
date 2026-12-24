package com.callmebaby.callroom.dto;

import java.net.URI;
import java.time.Instant;

import com.callmebaby.callroom.entity.ParticipantRole;
import com.callmebaby.callroom.entity.RoomStatus;

public record CallRoomCreateResponse(
        Integer callRoomId,
        Integer childId,
        RoomStatus roomStatus,
        String inviteToken,
        URI inviteUrl,
        String livekitUrl,
        String livekitToken,
        ParticipantRole participantRole,
        Instant expiresAt,
        Instant startedAt,
        Instant endedAt,
        long elapsedSeconds,
        Instant serverNow
) {
}
