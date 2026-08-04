package com.callmebaby.callroom.service;

import java.util.Set;

import org.junit.jupiter.api.Test;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CallRoomReconnectionGraceSchedulerTest {
    @Test
    void delegatesPendingRoomsToTheFinalizer() {
        CallRoomRedisService redisService = mock(CallRoomRedisService.class);
        CallRoomService callRoomService = mock(CallRoomService.class);
        when(redisService.findPendingReconnectionCallRoomIds()).thenReturn(Set.of(15, 16));
        CallRoomReconnectionGraceScheduler scheduler = new CallRoomReconnectionGraceScheduler(
                redisService,
                callRoomService
        );

        scheduler.finishExpiredRooms();

        verify(callRoomService).finishExpiredReconnectionGrace(15);
        verify(callRoomService).finishExpiredReconnectionGrace(16);
    }
}
