package com.callmebaby.callroom.service;

import java.util.List;
import java.util.Optional;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;

@Service
public class CallRoomRedisService {
    private static final DefaultRedisScript<Long> RELEASE_IF_VALUE_MATCHES = new DefaultRedisScript<>(
            "if redis.call('get', KEYS[1]) == ARGV[1] then "
                    + "return redis.call('del', KEYS[1]) "
                    + "else return 0 end",
            Long.class
    );

    private final StringRedisTemplate redisTemplate;
    private final CallRoomRedisKeyPolicy keyPolicy;

    public CallRoomRedisService(
            StringRedisTemplate redisTemplate,
            CallRoomRedisKeyPolicy keyPolicy
    ) {
        this.redisTemplate = redisTemplate;
        this.keyPolicy = keyPolicy;
    }

    public boolean acquireChildLock(Integer childId, String lockValue) {
        Boolean acquired = redisTemplate.opsForValue().setIfAbsent(
                keyPolicy.childLockKey(childId),
                requireValue("lockValue", lockValue),
                keyPolicy.childLockTtl()
        );
        return Boolean.TRUE.equals(acquired);
    }

    public void acquireChildLockOrThrow(Integer childId, String lockValue) {
        if (!acquireChildLock(childId, lockValue)) {
            throw new BusinessException(ErrorCode.CHILD_ALREADY_IN_CALL);
        }
    }

    public void bindChildLockToCallRoom(Integer childId, Integer callRoomId) {
        redisTemplate.opsForValue().set(
                keyPolicy.childLockKey(childId),
                String.valueOf(requirePositive("callRoomId", callRoomId)),
                keyPolicy.childLockTtl()
        );
    }

    public Optional<String> findChildLockValue(Integer childId) {
        return Optional.ofNullable(redisTemplate.opsForValue().get(keyPolicy.childLockKey(childId)));
    }

    public Optional<Integer> findActiveCallRoomId(Integer childId) {
        return findChildLockValue(childId).flatMap(this::parsePositiveInteger);
    }

    public boolean releaseChildLock(Integer childId, Integer callRoomId) {
        return releaseChildLock(childId, String.valueOf(requirePositive("callRoomId", callRoomId)));
    }

    public boolean releaseChildLock(Integer childId, String expectedLockValue) {
        String key = keyPolicy.childLockKey(childId);
        Long released = redisTemplate.execute(
                RELEASE_IF_VALUE_MATCHES,
                List.of(key),
                requireValue("expectedLockValue", expectedLockValue)
        );
        return Long.valueOf(1L).equals(released);
    }

    private Optional<Integer> parsePositiveInteger(String value) {
        try {
            int parsed = Integer.parseInt(value);
            if (parsed > 0) {
                return Optional.of(parsed);
            }
            return Optional.empty();
        } catch (NumberFormatException exception) {
            return Optional.empty();
        }
    }

    private Integer requirePositive(String fieldName, Integer value) {
        if (value == null || value <= 0) {
            throw new IllegalArgumentException(fieldName + " must be positive");
        }
        return value;
    }

    private String requireValue(String fieldName, String value) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(fieldName + " must not be blank");
        }
        return value.trim();
    }
}
