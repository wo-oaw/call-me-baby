package com.callmebaby.callroom.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.OptionalInt;

import com.callmebaby.callroom.entity.RoomStatus;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.integration.livekit.service.LiveKitRoomStateService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Fallback cleanup for rooms whose LiveKit webhook was lost or rejected.
 *
 * The scheduler only starts the existing reconnection grace period. It does
 * not end a room directly, and it does nothing when LiveKit cannot be queried
 * or still reports participants in the room.
 */
@Component
public class CallRoomOrphanReconciliationScheduler {
    private final CallRoomRepository callRoomRepository;
    private final CallRoomRedisService redisService;
    private final CallRoomService callRoomService;
    private final LiveKitRoomStateService liveKitRoomStateService;
    private final Clock clock;
    private final Duration minimumActiveAge;

    @Autowired
    public CallRoomOrphanReconciliationScheduler(
            CallRoomRepository callRoomRepository,
            CallRoomRedisService redisService,
            CallRoomService callRoomService,
            LiveKitRoomStateService liveKitRoomStateService,
            @Value("${CALL_ROOM_ORPHAN_RECONCILIATION_MIN_AGE_SECONDS:90}") long minimumActiveAgeSeconds
    ) {
        this(
                callRoomRepository,
                redisService,
                callRoomService,
                liveKitRoomStateService,
                Clock.systemUTC(),
                Duration.ofSeconds(minimumActiveAgeSeconds)
        );
    }

    CallRoomOrphanReconciliationScheduler(
            CallRoomRepository callRoomRepository,
            CallRoomRedisService redisService,
            CallRoomService callRoomService,
            LiveKitRoomStateService liveKitRoomStateService,
            Clock clock,
            Duration minimumActiveAge
    ) {
        if (minimumActiveAge.isNegative() || minimumActiveAge.isZero()) {
            throw new IllegalArgumentException("minimum active age must be positive");
        }
        this.callRoomRepository = callRoomRepository;
        this.redisService = redisService;
        this.callRoomService = callRoomService;
        this.liveKitRoomStateService = liveKitRoomStateService;
        this.clock = clock;
        this.minimumActiveAge = minimumActiveAge;
    }

    @Scheduled(fixedDelayString = "${CALL_ROOM_ORPHAN_RECONCILIATION_INTERVAL_MILLIS:30000}")
    public void reconcileOrphanedRooms() {
        Instant startedBefore = clock.instant().minus(minimumActiveAge);
        List<Integer> callRoomIds = callRoomRepository.findIdsForOrphanReconciliation(
                RoomStatus.ACTIVE,
                startedBefore
        );

        for (Integer callRoomId : callRoomIds) {
            OptionalInt participantCount = liveKitRoomStateService.findParticipantCount(callRoomId);
            if (participantCount.isEmpty()) {
                continue;
            }

            if (participantCount.getAsInt() > 0) {
                // A missed participant_joined webhook must not leave a stale
                // reconnection timer that would end a live call.
                redisService.cancelReconnectionTermination(callRoomId);
                continue;
            }

            if (!redisService.hasPendingReconnectionTermination(callRoomId)) {
                callRoomService.scheduleOrphanedActiveRoomTermination(callRoomId);
            }
        }
    }
}
