package com.callmebaby.callroom.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.OptionalInt;

import com.callmebaby.callroom.entity.RoomStatus;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.integration.livekit.service.LiveKitRoomStateService;
import org.junit.jupiter.api.Test;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CallRoomOrphanReconciliationSchedulerTest {
    private static final Instant NOW = Instant.parse("2026-08-05T00:00:00Z");

    @Test
    void schedulesGraceOnlyForAnOldRoomWithNoLiveKitParticipants() {
        CallRoomRepository repository = mock(CallRoomRepository.class);
        CallRoomRedisService redisService = mock(CallRoomRedisService.class);
        CallRoomService callRoomService = mock(CallRoomService.class);
        LiveKitRoomStateService liveKit = mock(LiveKitRoomStateService.class);
        when(repository.findIdsForOrphanReconciliation(RoomStatus.ACTIVE, NOW.minusSeconds(90)))
                .thenReturn(List.of(15));
        when(liveKit.findParticipantCount(15)).thenReturn(OptionalInt.of(0));
        when(redisService.hasPendingReconnectionTermination(15)).thenReturn(false);

        scheduler(repository, redisService, callRoomService, liveKit).reconcileOrphanedRooms();

        verify(callRoomService).scheduleOrphanedActiveRoomTermination(15);
    }

    @Test
    void doesNotEndRoomWhenLiveKitStillHasParticipants() {
        CallRoomRepository repository = mock(CallRoomRepository.class);
        CallRoomRedisService redisService = mock(CallRoomRedisService.class);
        CallRoomService callRoomService = mock(CallRoomService.class);
        LiveKitRoomStateService liveKit = mock(LiveKitRoomStateService.class);
        when(repository.findIdsForOrphanReconciliation(eq(RoomStatus.ACTIVE), eq(NOW.minusSeconds(90))))
                .thenReturn(List.of(15));
        when(liveKit.findParticipantCount(15)).thenReturn(OptionalInt.of(1));

        scheduler(repository, redisService, callRoomService, liveKit).reconcileOrphanedRooms();

        verify(redisService).cancelReconnectionTermination(15);
        verify(callRoomService, never()).scheduleOrphanedActiveRoomTermination(15);
    }

    @Test
    void doesNotChangeRoomWhenLiveKitCannotBeQueried() {
        CallRoomRepository repository = mock(CallRoomRepository.class);
        CallRoomRedisService redisService = mock(CallRoomRedisService.class);
        CallRoomService callRoomService = mock(CallRoomService.class);
        LiveKitRoomStateService liveKit = mock(LiveKitRoomStateService.class);
        when(repository.findIdsForOrphanReconciliation(eq(RoomStatus.ACTIVE), eq(NOW.minusSeconds(90))))
                .thenReturn(List.of(15));
        when(liveKit.findParticipantCount(15)).thenReturn(OptionalInt.empty());

        scheduler(repository, redisService, callRoomService, liveKit).reconcileOrphanedRooms();

        verify(callRoomService, never()).scheduleOrphanedActiveRoomTermination(15);
        verify(redisService, never()).cancelReconnectionTermination(15);
    }

    @Test
    void doesNotResetAnAlreadyPendingGracePeriod() {
        CallRoomRepository repository = mock(CallRoomRepository.class);
        CallRoomRedisService redisService = mock(CallRoomRedisService.class);
        CallRoomService callRoomService = mock(CallRoomService.class);
        LiveKitRoomStateService liveKit = mock(LiveKitRoomStateService.class);
        when(repository.findIdsForOrphanReconciliation(eq(RoomStatus.ACTIVE), eq(NOW.minusSeconds(90))))
                .thenReturn(List.of(15));
        when(liveKit.findParticipantCount(15)).thenReturn(OptionalInt.of(0));
        when(redisService.hasPendingReconnectionTermination(15)).thenReturn(true);

        scheduler(repository, redisService, callRoomService, liveKit).reconcileOrphanedRooms();

        verify(callRoomService, never()).scheduleOrphanedActiveRoomTermination(15);
    }

    private CallRoomOrphanReconciliationScheduler scheduler(
            CallRoomRepository repository,
            CallRoomRedisService redisService,
            CallRoomService callRoomService,
            LiveKitRoomStateService liveKit
    ) {
        return new CallRoomOrphanReconciliationScheduler(
                repository,
                redisService,
                callRoomService,
                liveKit,
                Clock.fixed(NOW, ZoneOffset.UTC),
                Duration.ofSeconds(90)
        );
    }
}
