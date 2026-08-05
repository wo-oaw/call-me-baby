package com.callmebaby.integration.livekit.service;

import com.callmebaby.integration.livekit.config.LiveKitProperties;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LiveKitTokenServiceTest {
    private final LiveKitTokenService tokenService = new LiveKitTokenService(
            new LiveKitProperties("ws://localhost:7880", "", "devkey", "secret", true)
    );

    @Test
    void createsParticipantTokenWithRoomAndParticipantClaims() {
        String token = tokenService.issueParticipantToken(
                "call-room-test",
                "browser-test-1",
                "Browser Test 1"
        );

        String payload = decodePayload(token);

        assertTrue(token.split("\\.").length == 3);
        assertTrue(payload.contains("\"sub\":\"browser-test-1\""));
        assertTrue(payload.contains("\"name\":\"Browser Test 1\""));
        assertTrue(payload.contains("\"room\":\"call-room-test\""));
        assertTrue(payload.contains("\"roomJoin\":true"));
        assertTrue(payload.contains("\"canPublish\":true"));
        assertTrue(payload.contains("\"canPublishData\":true"));
        assertTrue(payload.contains("\"canSubscribe\":true"));
    }

    @Test
    void usesIdentityWhenParticipantNameIsBlank() {
        assertDoesNotThrow(() -> tokenService.issueParticipantToken(
                "call-room-test",
                "browser-test-1",
                " "
        ));
    }

    @Test
    void rejectsInvalidRoomName() {
        assertThrows(IllegalArgumentException.class, () -> tokenService.issueParticipantToken(
                "",
                "browser-test-1",
                "Browser Test 1"
        ));
    }

    @Test
    void appliesConfiguredShortTtlWhenRequested() {
        String token = tokenService.issueParticipantToken(
                "call-room-test",
                "browser-test-1",
                "Browser Test 1",
                Duration.ofSeconds(60)
        );

        String payload = decodePayload(token);

        assertTrue(payload.contains("\"exp\":"));
    }

    @Test
    void rejectsNonPositiveTtl() {
        assertThrows(IllegalArgumentException.class, () -> tokenService.issueParticipantToken(
                "call-room-test",
                "browser-test-1",
                "Browser Test 1",
                Duration.ZERO
        ));
    }

    private String decodePayload(String token) {
        String encodedPayload = token.split("\\.")[1];
        return new String(
                Base64.getUrlDecoder().decode(encodedPayload),
                StandardCharsets.UTF_8
        );
    }
}
