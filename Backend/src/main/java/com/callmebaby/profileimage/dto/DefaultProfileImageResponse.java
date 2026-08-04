package com.callmebaby.profileimage.dto;

import java.time.Instant;

public record DefaultProfileImageResponse(
        String profileImageKey,
        String profileImageUrl,
        Instant expiresAt
) {
}
