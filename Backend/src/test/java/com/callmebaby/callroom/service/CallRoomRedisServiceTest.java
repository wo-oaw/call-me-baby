package com.callmebaby.callroom.service;

import java.time.Duration;
import java.util.List;
import java.util.Optional;

import com.callmebaby.callroom.config.CallRoomProperties;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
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
    private CallRoomRedisService service;

    @BeforeEach
    void setUp() {
        redisTemplate = mock(StringRedisTemplate.class);
        valueOperations = mock(ValueOperations.class);
        CallRoomRedisKeyPolicy keyPolicy = new CallRoomRedisKeyPolicy(new CallRoomProperties(
                "http://localhost:5173/call/invites",
                3600,
                600,
                3600,
                3600,
                7200,
                7200,
                7200
        ));

        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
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
    void rejectsInvalidArguments() {
        assertThatThrownBy(() -> service.acquireChildLock(0, "lock-value"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("childId");
        assertThatThrownBy(() -> service.acquireChildLock(3, " "))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("lockValue");
    }
}
