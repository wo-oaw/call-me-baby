package com.callmebaby.callroom.service;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import com.callmebaby.callroom.config.CallRoomProperties;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ListOperations;
import org.springframework.data.redis.core.SetOperations;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.data.redis.core.script.RedisScript;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@SuppressWarnings("unchecked")
class CallRoomRedisServiceTest {
    private StringRedisTemplate redisTemplate;
    private ValueOperations<String, String> valueOperations;
    private SetOperations<String, String> setOperations;
    private ListOperations<String, String> listOperations;
    private CallRoomRedisService service;

    @BeforeEach
    void setUp() {
        redisTemplate = mock(StringRedisTemplate.class);
        valueOperations = mock(ValueOperations.class);
        setOperations = mock(SetOperations.class);
        listOperations = mock(ListOperations.class);
        CallRoomRedisKeyPolicy keyPolicy = new CallRoomRedisKeyPolicy(new CallRoomProperties(
                "http://localhost:5173/call/invites",
                3600,
                600,
                3600,
                3600,
                7200,
                7200,
                7200,
                600,
                3,
                45
        ));

        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(redisTemplate.opsForSet()).thenReturn(setOperations);
        when(redisTemplate.opsForList()).thenReturn(listOperations);
        service = new CallRoomRedisService(redisTemplate, keyPolicy);
    }

    @Test
    void acquiresChildLockWithConfiguredTtl() {
        when(valueOperations.setIfAbsent(
                "call:lock:child:3",
                "creating-request-1",
                Duration.ofSeconds(3600)
        )).thenReturn(true);

        boolean acquired = service.acquireChildLock(3, "creating-request-1");

        assertThat(acquired).isTrue();
    }

    @Test
    void rejectsDuplicateChildLock() {
        when(valueOperations.setIfAbsent(
                "call:lock:child:3",
                "creating-request-2",
                Duration.ofSeconds(3600)
        )).thenReturn(false);

        boolean acquired = service.acquireChildLock(3, "creating-request-2");

        assertThat(acquired).isFalse();
    }

    @Test
    void throwsBusinessExceptionWhenChildIsAlreadyLocked() {
        when(valueOperations.setIfAbsent(
                "call:lock:child:3",
                "creating-request-2",
                Duration.ofSeconds(3600)
        )).thenReturn(false);

        assertThatThrownBy(() -> service.acquireChildLockOrThrow(3, "creating-request-2"))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.CHILD_ALREADY_IN_CALL);
    }

    @Test
    void bindsChildLockToPersistedCallRoomId() {
        service.bindChildLockToCallRoom(3, 15);

        verify(valueOperations).set("call:lock:child:3", "15", Duration.ofSeconds(3600));
    }

    @Test
    void readsChildLockValue() {
        when(valueOperations.get("call:lock:child:3")).thenReturn("15");

        Optional<String> lockValue = service.findChildLockValue(3);

        assertThat(lockValue).contains("15");
    }

    @Test
    void readsActiveCallRoomIdWhenLockValueIsNumeric() {
        when(valueOperations.get("call:lock:child:3")).thenReturn("15");

        Optional<Integer> activeCallRoomId = service.findActiveCallRoomId(3);

        assertThat(activeCallRoomId).contains(15);
    }

    @Test
    void ignoresNonNumericLockValueWhenReadingActiveCallRoomId() {
        when(valueOperations.get("call:lock:child:3")).thenReturn("creating-request-1");

        Optional<Integer> activeCallRoomId = service.findActiveCallRoomId(3);

        assertThat(activeCallRoomId).isEmpty();
    }

    @Test
    void releasesChildLockOnlyWhenValueMatches() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("call:lock:child:3")),
                eq("15")
        )).thenReturn(1L);

        boolean released = service.releaseChildLock(3, 15);

        assertThat(released).isTrue();
    }

    @Test
    void keepsChildLockWhenValueDoesNotMatch() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("call:lock:child:3")),
                eq("15")
        )).thenReturn(0L);

        boolean released = service.releaseChildLock(3, 15);

        assertThat(released).isFalse();
    }

    @Test
    void replacesOnlyTheExpectedChildLockForRetry() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("call:lock:child:3")),
                eq("15"),
                eq("retry-request-1"),
                eq("3600")
        )).thenReturn(1L);

        boolean replaced = service.replaceChildLockForRetry(3, 15, "retry-request-1");

        assertThat(replaced).isTrue();
    }

    @Test
    void releasesPendingCreationLockByItsOwnerValue() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("call:lock:child:3")),
                eq("creating-request-1")
        )).thenReturn(1L);

        boolean released = service.releaseChildLock(3, "creating-request-1");

        assertThat(released).isTrue();
    }

    @Test
    void savesAndReadsInvitePayloadWithInviteTtl() {
        service.saveInvite("invite-token", "{\"callRoomId\":15}");
        when(valueOperations.get("call:invite:invite-token")).thenReturn("{\"callRoomId\":15}");

        Optional<String> invite = service.findInvite("invite-token");

        verify(valueOperations).set("call:invite:invite-token", "{\"callRoomId\":15}", Duration.ofSeconds(600));
        assertThat(invite).contains("{\"callRoomId\":15}");
    }

    @Test
    void deletesInvitePayload() {
        when(redisTemplate.delete("call:invite:invite-token")).thenReturn(true);

        boolean deleted = service.deleteInvite("invite-token");

        assertThat(deleted).isTrue();
    }

    @Test
    void savesAndReadsGuestSessionPayloadWithGuestSessionTtl() {
        service.saveGuestSession("guest-token", "{\"callRoomId\":15}");
        when(valueOperations.get("call:guest-session:guest-token")).thenReturn("{\"callRoomId\":15}");

        Optional<String> guestSession = service.findGuestSession("guest-token");

        verify(valueOperations).set("call:guest-session:guest-token", "{\"callRoomId\":15}", Duration.ofSeconds(3600));
        assertThat(guestSession).contains("{\"callRoomId\":15}");
    }

    @Test
    void returnsEmptyWhenCanvasSnapshotDoesNotExist() {
        when(valueOperations.get("call:canvas:15")).thenReturn(null);

        Optional<String> canvasSnapshot = service.findCanvasSnapshot(15);

        assertThat(canvasSnapshot).isEmpty();
    }

    @Test
    void savesTemporaryCanvasSuggestionsAndSttPayloadsWithConfiguredTtls() {
        service.saveCanvasSnapshot(15, "{\"version\":1}");
        service.saveSuggestions(15, "[{\"id\":\"sug-1\"}]");
        service.saveStt(15, "{\"segments\":[]}");

        verify(valueOperations).set("call:canvas:15", "{\"version\":1}", Duration.ofSeconds(7200));
        verify(valueOperations).set("call:suggestions:15", "[{\"id\":\"sug-1\"}]", Duration.ofSeconds(7200));
        verify(valueOperations).set("call:stt:15", "{\"segments\":[]}", Duration.ofSeconds(7200));
    }

    @Test
    void storesDiaryRegenerationSourceWithTenMinuteTtl() {
        service.saveDiaryRegenerationSource(25, "{\"transcript\":[]}");

        verify(valueOperations).set(
                "diary:regeneration:source:25",
                "{\"transcript\":[]}",
                Duration.ofSeconds(600)
        );
    }

    @Test
    void storesAndReadsDiaryRegenerationHistoryWithTenMinuteTtl() {
        service.saveDiaryRegenerationBody(25, "generated body");
        when(listOperations.range("diary:regeneration:history:25", 0, -1))
                .thenReturn(List.of("first body", "generated body"));

        List<String> bodies = service.findDiaryRegenerationBodies(25);

        verify(listOperations).rightPush("diary:regeneration:history:25", "generated body");
        verify(listOperations).trim("diary:regeneration:history:25", 0, 3);
        verify(redisTemplate).expire("diary:regeneration:history:25", Duration.ofSeconds(600));
        assertThat(bodies).containsExactly("first body", "generated body");
    }

    @Test
    void claimsDiaryRegenerationAtomically() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("diary:regeneration:source:25", "diary:regeneration:used:25")),
                eq("3"),
                eq("600")
        )).thenReturn(2L);

        assertThat(service.claimDiaryRegeneration(25))
                .isEqualTo(CallRoomRedisService.DiaryRegenerationClaim.CLAIMED);
    }

    @Test
    void returnsLimitExceededWhenDiaryRegenerationCounterReachesMaximum() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("diary:regeneration:source:25", "diary:regeneration:used:25")),
                eq("3"),
                eq("600")
        )).thenReturn(0L);

        assertThat(service.claimDiaryRegeneration(25))
                .isEqualTo(CallRoomRedisService.DiaryRegenerationClaim.LIMIT_EXCEEDED);
    }

    @Test
    void returnsRemainingDiaryRegenerationAttemptsFromStoredCounter() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("diary:regeneration:source:25", "diary:regeneration:used:25")),
                eq("3")
        )).thenReturn(1L);

        assertThat(service.getRemainingDiaryRegenerationAttempts(25)).isEqualTo(1);
    }

    @Test
    void returnsMaximumDiaryRegenerationAttemptsWhenSourceExistsAndCounterDoesNot() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("diary:regeneration:source:25", "diary:regeneration:used:25")),
                eq("3")
        )).thenReturn(3L);

        assertThat(service.getRemainingDiaryRegenerationAttempts(25)).isEqualTo(3);
    }

    @Test
    void returnsNoRemainingDiaryRegenerationAttemptsWhenSourceExpired() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("diary:regeneration:source:25", "diary:regeneration:used:25")),
                eq("3")
        )).thenReturn(0L);

        assertThat(service.getRemainingDiaryRegenerationAttempts(25)).isZero();
    }

    @Test
    void savesCanvasSnapshotOnlyWhenVersionIsNewer() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("call:canvas:15")),
                eq("2"),
                eq("{\"version\":2}"),
                eq("7200")
        )).thenReturn(1L);

        boolean saved = service.saveCanvasSnapshotIfVersionNewer(15, 2, "{\"version\":2}");

        assertThat(saved).isTrue();
    }

    @Test
    void rejectsCanvasSnapshotWhenVersionIsStale() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("call:canvas:15")),
                eq("2"),
                eq("{\"version\":2}"),
                eq("7200")
        )).thenReturn(0L);

        boolean saved = service.saveCanvasSnapshotIfVersionNewer(15, 2, "{\"version\":2}");

        assertThat(saved).isFalse();
    }

    @Test
    void convertsCanvasSnapshotReadFailureToBusinessException() {
        when(valueOperations.get("call:canvas:15"))
                .thenThrow(new RedisConnectionFailureException("redis unavailable"));

        assertThatThrownBy(() -> service.findCanvasSnapshot(15))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INTERNAL_SERVER_ERROR);
    }

    @Test
    void convertsCanvasSnapshotVersionSaveFailureToBusinessException() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("call:canvas:15")),
                eq("2"),
                eq("{\"version\":2}"),
                eq("7200")
        )).thenThrow(new RedisConnectionFailureException("redis unavailable"));

        assertThatThrownBy(() -> service.saveCanvasSnapshotIfVersionNewer(15, 2, "{\"version\":2}"))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INTERNAL_SERVER_ERROR);
    }

    @Test
    void tracksLiveKitParticipantsWithTokenTtl() {
        service.markParticipantJoined(15, "parent-1-room-15");

        verify(setOperations).add("call:participants:15", "parent-1-room-15");
        verify(redisTemplate).expire("call:participants:15", Duration.ofSeconds(3600));
    }

    @Test
    void removesParticipantAndClearsRoomPresence() {
        service.markParticipantLeft(15, "child-3-room-15");
        service.clearParticipants(15);

        verify(setOperations).remove("call:participants:15", "child-3-room-15");
        verify(redisTemplate).delete("call:participants:15");
    }

    @Test
    void checksWhetherParticipantIsStillPresentBeforeAllowingReconnect() {
        when(setOperations.isMember("call:participants:15", "child-3-room-15"))
                .thenReturn(true);

        assertThat(service.isParticipantPresent(15, "child-3-room-15")).isTrue();
    }

    @Test
    void schedulesAndCancelsReconnectionTerminationAtomically() {
        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("call:reconnect:pending:15", "call:reconnect:pending:index")),
                eq("15"),
                eq("1785283245000"),
                eq("3645")
        )).thenReturn(1L);

        service.scheduleReconnectionTermination(
                15,
                Instant.parse("2026-07-29T00:00:45Z")
        );

        verify(redisTemplate).execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("call:reconnect:pending:15", "call:reconnect:pending:index")),
                eq("15"),
                eq("1785283245000"),
                eq("3645")
        );

        when(redisTemplate.execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("call:reconnect:pending:15", "call:reconnect:pending:index")),
                eq("15")
        )).thenReturn(2L);

        assertThat(service.cancelReconnectionTermination(15)).isTrue();
    }

    @Test
    void readsPendingReconnectionIndexAndChecksDeadline() {
        when(setOperations.members("call:reconnect:pending:index"))
                .thenReturn(Set.of("15", "invalid", "-1"));
        when(valueOperations.get("call:reconnect:pending:15"))
                .thenReturn("1785283245000");

        assertThat(service.findPendingReconnectionCallRoomIds()).containsExactly(15);
        assertThat(service.isReconnectionTerminationExpired(
                15,
                Instant.parse("2026-07-29T00:00:45Z")
        )).isTrue();
        assertThat(service.hasPendingReconnectionTermination(15)).isTrue();
    }

    @Test
    void convertsRedisFailureToBusinessException() {
        when(valueOperations.get("call:invite:invite-token"))
                .thenThrow(new RedisConnectionFailureException("redis unavailable"));

        assertThatThrownBy(() -> service.findInvite("invite-token"))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INTERNAL_SERVER_ERROR);
    }

    @Test
    void rejectsInvalidArguments() {
        assertThatThrownBy(() -> service.acquireChildLock(0, "lock-value"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("childId");
        assertThatThrownBy(() -> service.acquireChildLock(3, " "))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("lockValue");
    }
}
