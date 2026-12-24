package com.callmebaby.integration.livekit.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.util.Base64;

import com.callmebaby.callroom.service.CallRoomNamingPolicy;
import com.callmebaby.callroom.service.CallRoomService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.integration.livekit.config.LiveKitProperties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class LiveKitWebhookServiceTest {
    private static final String API_KEY = "api-key";
    private static final String API_SECRET = "webhook-secret";

    private CallRoomService callRoomService;
    private LiveKitWebhookService service;

    @BeforeEach
    void setUp() {
        callRoomService = mock(CallRoomService.class);
        service = new LiveKitWebhookService(
                new LiveKitProperties("wss://livekit.example.com", "", API_KEY, API_SECRET, true),
                new CallRoomNamingPolicy(),
                callRoomService
        );
    }

    @Test
    void verifiesSignatureAndSynchronizesParticipantJoined() {
        String body = """
                {
                  "event": "participant_joined",
                  "room": {"name": "call-room-15", "numParticipants": 1},
                  "participant": {"identity": "parent-1-room-15"}
                }
                """;

        service.receive(body, authorizationFor(body));

        verify(callRoomService).synchronizeParticipantJoined(15, "parent-1-room-15");
    }

    @Test
    void synchronizesRoomFinishedAndUsesRoomParticipantCountOnLeave() {
        String leftBody = """
                {
                  "event": "participant_left",
                  "room": {"name": "call-room-15", "numParticipants": 0},
                  "participant": {"identity": "child-3-room-15"}
                }
                """;
        String finishedBody = """
                {
                  "event": "room_finished",
                  "room": {"name": "call-room-15"}
                }
                """;

        service.receive(leftBody, authorizationFor(leftBody));
        service.receive(finishedBody, authorizationFor(finishedBody));

        verify(callRoomService).synchronizeParticipantLeft(15, "child-3-room-15", 0);
        verify(callRoomService).synchronizeRoomFinished(15);
    }

    @Test
    void ignoresLiveKitRoomsThatAreNotCallMeBabyRooms() {
        String body = """
                {
                  "event": "participant_joined",
                  "room": {"name": "call-room-test", "numParticipants": 1},
                  "participant": {"identity": "browser-test-1"}
                }
                """;

        service.receive(body, authorizationFor(body));

        verifyNoInteractions(callRoomService);
    }

    @Test
    void rejectsInvalidWebhookSignature() {
        String body = "{\"event\":\"room_finished\",\"room\":{\"name\":\"call-room-15\"}}";

        assertThatThrownBy(() -> service.receive(body, "invalid-token"))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_LIVEKIT_WEBHOOK);
    }

    private String authorizationFor(String body) {
        String header = base64Url("{\"alg\":\"HS256\",\"typ\":\"JWT\"}");
        String payload = base64Url("{\"iss\":\"" + API_KEY + "\",\"sha256\":\"" + sha256(body) + "\"}");
        String signingInput = header + "." + payload;
        return signingInput + "." + base64Url(hmacSha256(signingInput));
    }

    private String sha256(String body) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(body.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(digest);
        } catch (Exception exception) {
            throw new AssertionError(exception);
        }
    }

    private String base64Url(String value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }

    private String base64Url(byte[] value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
    }

    private byte[] hmacSha256(String value) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(API_SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return mac.doFinal(value.getBytes(StandardCharsets.UTF_8));
        } catch (Exception exception) {
            throw new AssertionError(exception);
        }
    }
}
