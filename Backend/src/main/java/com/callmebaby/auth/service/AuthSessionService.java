package com.callmebaby.auth.service;

import java.time.Duration;
import java.util.Objects;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;

/** Stores the one currently valid login session for each parent account. */
@Service
public class AuthSessionService {
    private static final String SESSION_KEY_PREFIX = "auth:session:parent:";
    private static final DefaultRedisScript<Long> REVOKE_IF_MATCHES = new DefaultRedisScript<>(
            "if redis.call('get', KEYS[1]) == ARGV[1] then "
                    + "return redis.call('del', KEYS[1]) "
                    + "else return 0 end",
            Long.class
    );

    private final StringRedisTemplate redisTemplate;

    public AuthSessionService(StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    public void activate(Integer parentId, String sessionId, long expirationSeconds) {
        redisTemplate.opsForValue().set(
                key(parentId),
                requireSessionId(sessionId),
                Duration.ofSeconds(expirationSeconds)
        );
    }

    public boolean isCurrent(Integer parentId, String sessionId) {
        if (parentId == null || sessionId == null || sessionId.isBlank()) {
            return false;
        }
        return Objects.equals(sessionId, redisTemplate.opsForValue().get(key(parentId)));
    }

    public void revoke(Integer parentId) {
        if (parentId != null) {
            redisTemplate.delete(key(parentId));
        }
    }

    public void revokeIfCurrent(Integer parentId, String sessionId) {
        if (parentId == null || sessionId == null || sessionId.isBlank()) {
            return;
        }
        redisTemplate.execute(
                REVOKE_IF_MATCHES,
                java.util.List.of(key(parentId)),
                sessionId
        );
    }

    private String key(Integer parentId) {
        if (parentId == null || parentId <= 0) {
            throw new IllegalArgumentException("Parent id must be positive");
        }
        return SESSION_KEY_PREFIX + parentId;
    }

    private String requireSessionId(String sessionId) {
        if (sessionId == null || sessionId.isBlank()) {
            throw new IllegalArgumentException("Session id must not be blank");
        }
        return sessionId;
    }
}
