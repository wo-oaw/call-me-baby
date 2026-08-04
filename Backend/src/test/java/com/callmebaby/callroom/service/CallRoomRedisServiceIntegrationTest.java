package com.callmebaby.callroom.service;

import java.time.Duration;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("dev")
@TestPropertySource(properties = {
        "app.call-room.child-lock-expiration-seconds=1",
        "app.call-room.invite-expiration-seconds=1",
        "app.call-room.guest-session-expiration-seconds=1",
        "app.call-room.livekit-token-expiration-seconds=1",
        "app.call-room.canvas-snapshot-expiration-seconds=1",
        "app.call-room.suggestions-expiration-seconds=1",
        "app.call-room.stt-expiration-seconds=1"
})
class CallRoomRedisServiceIntegrationTest {
    private static final Integer CHILD_ID = 990001;
    private static final Integer CALL_ROOM_ID = 990002;
    private static final String INVITE_TOKEN = "integration-invite-token";
    private static final String GUEST_SESSION_TOKEN = "integration-guest-session-token";

    @Autowired
    private StringRedisTemplate redisTemplate;

    @Autowired
    private CallRoomRedisService redisService;

    @Autowired
    private CallRoomRedisKeyPolicy keyPolicy;

    @BeforeEach
    void setUp() {
        assumeRedisAvailable();
        cleanKeys();
    }

    @AfterEach
    void tearDown() {
        if (isRedisAvailable()) {
            cleanKeys();
        }
    }

    @Test
    void preventsDuplicateChildLockAndReleasesOnlyMatchingValue() {
        assertThat(redisService.acquireChildLock(CHILD_ID, "owner-1")).isTrue();
        assertThat(redisService.acquireChildLock(CHILD_ID, "owner-2")).isFalse();
        assertThat(redisService.releaseChildLock(CHILD_ID, "owner-2")).isFalse();
        assertThat(redisService.findChildLockValue(CHILD_ID)).contains("owner-1");

        assertThat(redisService.releaseChildLock(CHILD_ID, "owner-1")).isTrue();
        assertThat(redisService.findChildLockValue(CHILD_ID)).isEmpty();
    }

    @Test
    void expiresAbandonedChildLockByTtl() throws InterruptedException {
        assertThat(redisService.acquireChildLock(CHILD_ID, "owner-1")).isTrue();

        awaitMissing(() -> redisService.findChildLockValue(CHILD_ID));

        assertThat(redisService.findChildLockValue(CHILD_ID)).isEmpty();
    }

    @Test
    void expiresInvitePayloadAndReturnsEmptyForInvalidInvite() throws InterruptedException {
        redisService.saveInvite(INVITE_TOKEN, "{\"callRoomId\":990002}");
        assertThat(redisService.findInvite(INVITE_TOKEN)).contains("{\"callRoomId\":990002}");
        assertThat(redisService.findInvite("missing-invite-token")).isEmpty();

        awaitMissing(() -> redisService.findInvite(INVITE_TOKEN));

        assertThat(redisService.findInvite(INVITE_TOKEN)).isEmpty();
    }

    @Test
    void storesGuestSessionAndCanvasThenReturnsEmptyWhenCanvasIsMissing() {
        redisService.saveGuestSession(GUEST_SESSION_TOKEN, "{\"role\":\"CHILD\"}");
        redisService.saveCanvasSnapshot(CALL_ROOM_ID, "{\"version\":1}");

        assertThat(redisService.findGuestSession(GUEST_SESSION_TOKEN)).contains("{\"role\":\"CHILD\"}");
        assertThat(redisService.findCanvasSnapshot(CALL_ROOM_ID)).contains("{\"version\":1}");
        assertThat(redisService.findCanvasSnapshot(CALL_ROOM_ID + 1)).isEmpty();
    }

    @Test
    void savesCanvasSnapshotOnlyWhenVersionIncreases() {
        assertThat(redisService.saveCanvasSnapshotIfVersionNewer(CALL_ROOM_ID, 2, "{\"version\":2}")).isTrue();
        assertThat(redisService.saveCanvasSnapshotIfVersionNewer(CALL_ROOM_ID, 2, "{\"version\":2}")).isFalse();
        assertThat(redisService.saveCanvasSnapshotIfVersionNewer(CALL_ROOM_ID, 1, "{\"version\":1}")).isFalse();
        assertThat(redisService.saveCanvasSnapshotIfVersionNewer(CALL_ROOM_ID, 3, "{\"version\":3}")).isTrue();

        assertThat(redisService.findCanvasSnapshot(CALL_ROOM_ID)).contains("{\"version\":3}");
    }

    @Test
    // 추천 목록 실제 Redis CAS 검증
    void updatesSuggestionsOnlyWhenExpectedPayloadMatches() {
        String initial = "{\"items\":[]}";
        String updated = "{\"items\":[{\"id\":1}]}";
        String staleUpdate = "{\"items\":[{\"id\":2}]}";

        assertThat(redisService.compareAndSetSuggestions(
                CALL_ROOM_ID,
                Optional.empty(),
                initial
        )).isTrue();
        assertThat(redisService.compareAndSetSuggestions(
                CALL_ROOM_ID,
                Optional.of(initial),
                updated
        )).isTrue();
        assertThat(redisService.compareAndSetSuggestions(
                CALL_ROOM_ID,
                Optional.of(initial),
                staleUpdate
        )).isFalse();
        assertThat(redisService.findSuggestions(CALL_ROOM_ID)).contains(updated);
    }

    @Test
    // 추천 상태와 비동기 신호 원자 저장 검증
    void enqueuesSignalOnlyWhenSuggestionUpdateSucceeds() {
        String initial = "{\"items\":[]}";
        String updated = "{\"items\":[{\"id\":1}]}";
        String staleUpdate = "{\"items\":[{\"id\":2}]}";
        String signal = "{\"eventId\":\"signal-1\"}";

        assertThat(redisService.compareAndSetSuggestions(
                CALL_ROOM_ID,
                Optional.empty(),
                initial
        )).isTrue();
        assertThat(redisService.compareAndSetSuggestionsAndEnqueue(
                CALL_ROOM_ID,
                Optional.of(initial),
                updated,
                signal
        )).isTrue();
        assertThat(redisService.compareAndSetSuggestionsAndEnqueue(
                CALL_ROOM_ID,
                Optional.of(initial),
                staleUpdate,
                "{\"eventId\":\"signal-2\"}"
        )).isFalse();

        assertThat(redisService.findSuggestions(CALL_ROOM_ID)).contains(updated);
        assertThat(redisTemplate.opsForStream()
                .size(keyPolicy.conversationSignalStreamKey()))
                .isEqualTo(1L);
    }

    @Test
    void expiresCanvasSnapshotSavedByVersionGuard() throws InterruptedException {
        assertThat(redisService.saveCanvasSnapshotIfVersionNewer(CALL_ROOM_ID, 1, "{\"version\":1}")).isTrue();
        assertThat(redisService.findCanvasSnapshot(CALL_ROOM_ID)).contains("{\"version\":1}");

        awaitMissing(() -> redisService.findCanvasSnapshot(CALL_ROOM_ID));

        assertThat(redisService.findCanvasSnapshot(CALL_ROOM_ID)).isEmpty();
    }

    private void awaitMissing(SupplierWithException<Optional<String>> lookup) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(3).toNanos();
        while (System.nanoTime() < deadline) {
            if (lookup.get().isEmpty()) {
                return;
            }
            Thread.sleep(100);
        }
    }

    private void cleanKeys() {
        redisTemplate.delete(keyPolicy.childLockKey(CHILD_ID));
        redisTemplate.delete(keyPolicy.inviteKey(INVITE_TOKEN));
        redisTemplate.delete(keyPolicy.inviteKey("missing-invite-token"));
        redisTemplate.delete(keyPolicy.guestSessionKey(GUEST_SESSION_TOKEN));
        redisTemplate.delete(keyPolicy.canvasKey(CALL_ROOM_ID));
        redisTemplate.delete(keyPolicy.canvasKey(CALL_ROOM_ID + 1));
        redisTemplate.delete(keyPolicy.suggestionsKey(CALL_ROOM_ID));
        redisTemplate.delete(keyPolicy.sttKey(CALL_ROOM_ID));
        redisTemplate.delete(keyPolicy.conversationSignalStreamKey());
        redisTemplate.delete(keyPolicy.conversationSignalDeadStreamKey());
    }

    private void assumeRedisAvailable() {
        Assumptions.assumeTrue(isRedisAvailable(), "Redis is not available on the configured test host");
    }

    private boolean isRedisAvailable() {
        try (RedisConnection connection = redisTemplate.getConnectionFactory().getConnection()) {
            String pong = connection.ping();
            return pong != null;
        } catch (RedisConnectionFailureException exception) {
            return false;
        }
    }

    @FunctionalInterface
    private interface SupplierWithException<T> {
        T get() throws InterruptedException;
    }
}
