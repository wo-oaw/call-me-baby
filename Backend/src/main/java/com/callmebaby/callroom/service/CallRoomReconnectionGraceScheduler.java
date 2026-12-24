package com.callmebaby.callroom.service;

import java.util.Set;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Completes rooms whose LiveKit disconnect grace period elapsed.
 *
 * Redis is used as the short-lived work index so this does not require a database
 * polling query for every call room.
 */
@Component
public class CallRoomReconnectionGraceScheduler {
    private final CallRoomRedisService redisService;
    private final CallRoomService callRoomService;

    public CallRoomReconnectionGraceScheduler(
            CallRoomRedisService redisService,
            CallRoomService callRoomService
    ) {
        this.redisService = redisService;
        this.callRoomService = callRoomService;
    }

    @Scheduled(fixedDelayString = "${CALL_ROOM_RECONNECTION_FINALIZER_INTERVAL_MILLIS:1000}")
    public void finishExpiredRooms() {
        Set<Integer> pendingCallRoomIds = redisService.findPendingReconnectionCallRoomIds();
        for (Integer callRoomId : pendingCallRoomIds) {
            callRoomService.finishExpiredReconnectionGrace(callRoomId);
        }
    }
}
