package com.callmebaby.integration.livekit.service;

import com.callmebaby.integration.livekit.config.LiveKitProperties;
import io.livekit.server.AccessToken;
import io.livekit.server.CanPublish;
import io.livekit.server.CanSubscribe;
import io.livekit.server.RoomJoin;
import io.livekit.server.RoomName;
import org.springframework.stereotype.Service;

@Service
public class LiveKitTokenService {
    private static final int MAX_ROOM_NAME_LENGTH = 100;
    private static final int MAX_IDENTITY_LENGTH = 100;
    private static final int MAX_NAME_LENGTH = 100;

    private final LiveKitProperties properties;

    public LiveKitTokenService(LiveKitProperties properties) {
        this.properties = properties;
    }

    public String issueParticipantToken(String roomName, String identity, String name) {
        validateConfiguration();
        validateValue("roomName", roomName, MAX_ROOM_NAME_LENGTH);
        validateValue("identity", identity, MAX_IDENTITY_LENGTH);

        String participantName = name == null || name.isBlank() ? identity : name.trim();
        validateValue("name", participantName, MAX_NAME_LENGTH);

        AccessToken token = new AccessToken(properties.apiKey(), properties.apiSecret());
        token.setIdentity(identity);
        token.setName(participantName);

        token.addGrants(
                new RoomJoin(true),
                new RoomName(roomName),
                new CanPublish(true),
                new CanSubscribe(true)
        );

        return token.toJwt();
    }

    private void validateConfiguration() {
        if (properties.url().isBlank()
                || properties.apiKey().isBlank()
                || properties.apiSecret().isBlank()) {
            throw new IllegalStateException("LiveKit connection settings are not configured");
        }
    }

    private void validateValue(String fieldName, String value, int maxLength) {
        if (value == null || value.isBlank() || value.length() > maxLength) {
            throw new IllegalArgumentException(fieldName + " must be between 1 and " + maxLength + " characters");
        }
    }
}
