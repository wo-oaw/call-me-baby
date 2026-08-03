package com.callmebaby.callroom.service;

import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.springframework.dao.DataAccessException;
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
    private static final DefaultRedisScript<Long> REPLACE_CHILD_LOCK_IF_AVAILABLE = new DefaultRedisScript<>(
            "local current = redis.call('get', KEYS[1]) "
                    + "if current and current ~= ARGV[1] then return 0 end "
                    + "redis.call('set', KEYS[1], ARGV[2], 'EX', ARGV[3]) "
                    + "return 1",
            Long.class
    );
    private static final DefaultRedisScript<Long> COMPARE_AND_SET_VALUE = new DefaultRedisScript<>(
            "local current = redis.call('get', KEYS[1]) "
                    + "if ARGV[1] == '0' then "
                    + "if current then return 0 end "
                    + "else "
                    + "if not current or current ~= ARGV[2] then return 0 end "
                    + "end "
                    + "redis.call('set', KEYS[1], ARGV[3], 'EX', ARGV[4]) "
                    + "return 1",
            Long.class
    );
    private static final DefaultRedisScript<Long> COMPARE_SET_AND_ENQUEUE_SIGNAL = new DefaultRedisScript<>(
            "local current = redis.call('get', KEYS[1]) "
                    + "if ARGV[1] == '0' then "
                    + "if current then return 0 end "
                    + "else "
                    + "if not current or current ~= ARGV[2] then return 0 end "
                    + "end "
                    + "redis.call('set', KEYS[1], ARGV[3], 'EX', ARGV[4]) "
                    + "redis.call('xadd', KEYS[2], '*', 'payload', ARGV[5]) "
                    + "return 1",
            Long.class
    );
    private static final DefaultRedisScript<Long> SAVE_CANVAS_IF_VERSION_NEWER = new DefaultRedisScript<>(
            "local current = redis.call('get', KEYS[1]) "
                    + "local requestedVersion = tonumber(ARGV[1]) "
                    + "if current then "
                    + "local decoded = cjson.decode(current) "
                    + "local currentVersion = tonumber(decoded['version']) "
                    + "if currentVersion ~= nil and currentVersion >= requestedVersion then "
                    + "return 0 "
                    + "end "
                    + "end "
                    + "redis.call('set', KEYS[1], ARGV[2], 'EX', ARGV[3]) "
                    + "return 1",
            Long.class
    );
    private static final DefaultRedisScript<Long> CLAIM_DIARY_REGENERATION = new DefaultRedisScript<>(
            "if redis.call('exists', KEYS[1]) == 0 then "
                    + "return -1 "
                    + "end "
                    + "local current = tonumber(redis.call('get', KEYS[2]) or '0') or 1 "
                    + "local maximum = tonumber(ARGV[1]) "
                    + "if current >= maximum then "
                    + "return 0 "
                    + "end "
                    + "local next = current + 1 "
                    + "redis.call('set', KEYS[2], tostring(next), 'EX', ARGV[2]) "
                    + "return next",
            Long.class
    );
    private static final DefaultRedisScript<Long> REFRESH_DIARY_REGENERATION = new DefaultRedisScript<>(
            "local refreshed = redis.call('expire', KEYS[1], ARGV[1]) "
                    + "if redis.call('exists', KEYS[2]) == 1 then "
                    + "redis.call('expire', KEYS[2], ARGV[1]) "
                    + "end "
                    + "return refreshed",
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
        return withRedis(() -> {
            Boolean acquired = redisTemplate.opsForValue().setIfAbsent(
                    keyPolicy.childLockKey(childId),
                    requireValue("lockValue", lockValue),
                    keyPolicy.childLockTtl()
            );
            return Boolean.TRUE.equals(acquired);
        });
    }

    public void acquireChildLockOrThrow(Integer childId, String lockValue) {
        if (!acquireChildLock(childId, lockValue)) {
            throw new BusinessException(ErrorCode.CHILD_ALREADY_IN_CALL);
        }
    }

    public void bindChildLockToCallRoom(Integer childId, Integer callRoomId) {
        withRedis(() -> {
            redisTemplate.opsForValue().set(
                    keyPolicy.childLockKey(childId),
                    String.valueOf(requirePositive("callRoomId", callRoomId)),
                    keyPolicy.childLockTtl()
            );
            return null;
        });
    }

    public Optional<String> findChildLockValue(Integer childId) {
        return withRedis(() -> Optional.ofNullable(redisTemplate.opsForValue().get(keyPolicy.childLockKey(childId))));
    }

    public Optional<Integer> findActiveCallRoomId(Integer childId) {
        return findChildLockValue(childId).flatMap(this::parsePositiveInteger);
    }

    public boolean releaseChildLock(Integer childId, Integer callRoomId) {
        return releaseChildLock(childId, String.valueOf(requirePositive("callRoomId", callRoomId)));
    }

    public boolean releaseChildLock(Integer childId, String expectedLockValue) {
        return withRedis(() -> {
            String key = keyPolicy.childLockKey(childId);
            Long released = redisTemplate.execute(
                    RELEASE_IF_VALUE_MATCHES,
                    List.of(key),
                    requireValue("expectedLockValue", expectedLockValue)
            );
            return Long.valueOf(1L).equals(released);
        });
    }

    /**
     * Replaces the lock owned by the failed room, or acquires it when the old lock has already expired.
     * A different current owner is never overwritten.
     */
    public boolean replaceChildLockForRetry(
            Integer childId,
            Integer expectedCallRoomId,
            String retryLockValue
    ) {
        return withRedis(() -> {
            Long replaced = redisTemplate.execute(
                    REPLACE_CHILD_LOCK_IF_AVAILABLE,
                    List.of(keyPolicy.childLockKey(childId)),
                    String.valueOf(requirePositive("expectedCallRoomId", expectedCallRoomId)),
                    requireValue("retryLockValue", retryLockValue),
                    String.valueOf(keyPolicy.childLockTtl().toSeconds())
            );
            return Long.valueOf(1L).equals(replaced);
        });
    }

    public void saveInvite(String inviteToken, String payload) {
        setValue(keyPolicy.inviteKey(inviteToken), payload, keyPolicy.inviteTtl());
    }

    public Optional<String> findInvite(String inviteToken) {
        return getValue(keyPolicy.inviteKey(inviteToken));
    }

    public boolean deleteInvite(String inviteToken) {
        return deleteValue(keyPolicy.inviteKey(inviteToken));
    }

    public void saveGuestSession(String guestSessionToken, String payload) {
        setValue(keyPolicy.guestSessionKey(guestSessionToken), payload, keyPolicy.guestSessionTtl());
    }

    public Optional<String> findGuestSession(String guestSessionToken) {
        return getValue(keyPolicy.guestSessionKey(guestSessionToken));
    }

    public boolean deleteGuestSession(String guestSessionToken) {
        return deleteValue(keyPolicy.guestSessionKey(guestSessionToken));
    }

    public void saveCanvasSnapshot(Integer callRoomId, String payload) {
        setValue(keyPolicy.canvasKey(callRoomId), payload, keyPolicy.canvasSnapshotTtl());
    }

    public boolean saveCanvasSnapshotIfVersionNewer(Integer callRoomId, Integer version, String payload) {
        return withRedis(() -> {
            Long saved = redisTemplate.execute(
                    SAVE_CANVAS_IF_VERSION_NEWER,
                    List.of(keyPolicy.canvasKey(callRoomId)),
                    String.valueOf(requirePositive("version", version)),
                    requireValue("payload", payload),
                    String.valueOf(keyPolicy.canvasSnapshotTtl().toSeconds())
            );
            return Long.valueOf(1L).equals(saved);
        });
    }

    public Optional<String> findCanvasSnapshot(Integer callRoomId) {
        return getValue(keyPolicy.canvasKey(callRoomId));
    }

    public void saveSuggestions(Integer callRoomId, String payload) {
        setValue(keyPolicy.suggestionsKey(callRoomId), payload, keyPolicy.suggestionsTtl());
    }

    // 추천 목록 비교 후 저장
    public boolean compareAndSetSuggestions(
            Integer callRoomId,
            Optional<String> expectedPayload,
            String payload
    ) {
        return compareAndSetValue(
                keyPolicy.suggestionsKey(callRoomId),
                expectedPayload,
                payload,
                keyPolicy.suggestionsTtl()
        );
    }

    /** 추천 상태와 비동기 신호 원자 저장 */
    public boolean compareAndSetSuggestionsAndEnqueue(
            Integer callRoomId,
            Optional<String> expectedPayload,
            String payload,
            String signalPayload
    ) {
        return withRedis(() -> {
            Optional<String> expected = expectedPayload == null ? Optional.empty() : expectedPayload;
            Long saved = redisTemplate.execute(
                    COMPARE_SET_AND_ENQUEUE_SIGNAL,
                    List.of(
                            keyPolicy.suggestionsKey(callRoomId),
                            keyPolicy.conversationSignalStreamKey()
                    ),
                    expected.isPresent() ? "1" : "0",
                    expected.orElse(""),
                    requireValue("payload", payload),
                    String.valueOf(keyPolicy.suggestionsTtl().toSeconds()),
                    requireValue("signalPayload", signalPayload)
            );
            return Long.valueOf(1L).equals(saved);
        });
    }

    public Optional<String> findSuggestions(Integer callRoomId) {
        return getValue(keyPolicy.suggestionsKey(callRoomId));
    }

    public void saveStt(Integer callRoomId, String payload) {
        setValue(keyPolicy.sttKey(callRoomId), payload, keyPolicy.sttTtl());
    }

    // STT 목록 비교 후 저장
    public boolean compareAndSetStt(
            Integer callRoomId,
            Optional<String> expectedPayload,
            String payload
    ) {
        return compareAndSetValue(
                keyPolicy.sttKey(callRoomId),
                expectedPayload,
                payload,
                keyPolicy.sttTtl()
        );
    }

    public Optional<String> findStt(Integer callRoomId) {
        return getValue(keyPolicy.sttKey(callRoomId));
    }

    public void saveDiaryRegenerationSource(Integer diaryId, String payload) {
        setValue(
                keyPolicy.diaryRegenerationSourceKey(diaryId),
                payload,
                keyPolicy.diaryRegenerationTtl()
        );
    }

    public Optional<String> findDiaryRegenerationSource(Integer diaryId) {
        return getValue(keyPolicy.diaryRegenerationSourceKey(diaryId));
    }

    public boolean refreshDiaryRegenerationSource(Integer diaryId) {
        return withRedis(() -> Long.valueOf(1L).equals(redisTemplate.execute(
                REFRESH_DIARY_REGENERATION,
                List.of(
                        keyPolicy.diaryRegenerationSourceKey(diaryId),
                        keyPolicy.diaryRegenerationUsedKey(diaryId)
                ),
                String.valueOf(keyPolicy.diaryRegenerationTtl().toSeconds())
        )));
    }

    public DiaryRegenerationClaim claimDiaryRegeneration(Integer diaryId) {
        return withRedis(() -> {
            Long result = redisTemplate.execute(
                    CLAIM_DIARY_REGENERATION,
                    List.of(
                            keyPolicy.diaryRegenerationSourceKey(diaryId),
                            keyPolicy.diaryRegenerationUsedKey(diaryId)
                    ),
                    String.valueOf(keyPolicy.diaryRegenerationMaxAttempts()),
                    String.valueOf(keyPolicy.diaryRegenerationTtl().toSeconds())
            );
            if (Long.valueOf(1L).equals(result)) {
                return DiaryRegenerationClaim.CLAIMED;
            }
            if (Long.valueOf(0L).equals(result)) {
                return DiaryRegenerationClaim.LIMIT_EXCEEDED;
            }
            return DiaryRegenerationClaim.SOURCE_EXPIRED;
        });
    }

    public void markParticipantJoined(Integer callRoomId, String participantIdentity) {
        withRedis(() -> {
            String key = keyPolicy.participantsKey(callRoomId);
            redisTemplate.opsForSet().add(key, requireParticipantIdentity(participantIdentity));
            redisTemplate.expire(key, keyPolicy.participantsTtl());
            return null;
        });
    }

    public void markParticipantLeft(Integer callRoomId, String participantIdentity) {
        withRedis(() -> {
            redisTemplate.opsForSet().remove(
                    keyPolicy.participantsKey(callRoomId),
                    requireParticipantIdentity(participantIdentity)
            );
            return null;
        });
    }

    public boolean clearParticipants(Integer callRoomId) {
        return deleteValue(keyPolicy.participantsKey(callRoomId));
    }

    private void setValue(String key, String payload, Duration ttl) {
        withRedis(() -> {
            redisTemplate.opsForValue().set(key, requireValue("payload", payload), ttl);
            return null;
        });
    }

    private Optional<String> getValue(String key) {
        return withRedis(() -> Optional.ofNullable(redisTemplate.opsForValue().get(key)));
    }

    private boolean deleteValue(String key) {
        return withRedis(() -> Boolean.TRUE.equals(redisTemplate.delete(key)));
    }

    // Redis 문자열 원자 갱신
    private boolean compareAndSetValue(
            String key,
            Optional<String> expectedPayload,
            String payload,
            Duration ttl
    ) {
        return withRedis(() -> {
            Optional<String> expected = expectedPayload == null ? Optional.empty() : expectedPayload;
            Long saved = redisTemplate.execute(
                    COMPARE_AND_SET_VALUE,
                    List.of(key),
                    expected.isPresent() ? "1" : "0",
                    expected.orElse(""),
                    requireValue("payload", payload),
                    String.valueOf(ttl.toSeconds())
            );
            return Long.valueOf(1L).equals(saved);
        });
    }

    private <T> T withRedis(Supplier<T> operation) {
        try {
            return operation.get();
        } catch (DataAccessException exception) {
            throw new BusinessException(ErrorCode.INTERNAL_SERVER_ERROR, "Redis temporary storage unavailable");
        }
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

    private String requireParticipantIdentity(String participantIdentity) {
        String identity = requireValue("participantIdentity", participantIdentity);
        if (identity.length() > 200) {
            throw new IllegalArgumentException("participantIdentity must be at most 200 characters");
        }
        return identity;
    }

    public enum DiaryRegenerationClaim {
        CLAIMED,
        LIMIT_EXCEEDED,
        SOURCE_EXPIRED
    }
}
