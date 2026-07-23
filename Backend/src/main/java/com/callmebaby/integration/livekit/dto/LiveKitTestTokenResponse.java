package com.callmebaby.integration.livekit.dto;

public record LiveKitTestTokenResponse(
        String serverUrl,
        String roomName,
        String identity,
        String token
) {
}
