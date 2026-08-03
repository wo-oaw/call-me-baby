package com.callmebaby.callroom.dto;

import java.net.URI;
import java.time.Instant;

public record CallInviteLinkResponse(
        Integer callRoomId,
        String inviteToken,
        URI inviteUrl,
        Instant expiresAt
) {
}
