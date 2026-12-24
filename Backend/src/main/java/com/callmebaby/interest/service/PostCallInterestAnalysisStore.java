package com.callmebaby.interest.service;

import java.util.List;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Predicate;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.interest.config.PostCallInterestAnalysisProperties;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/** 통화 후 관심사 분석 Redis 저장소 */
@Service
public class PostCallInterestAnalysisStore {
    private static final String KEY_PREFIX = "call:interest-analysis:";
    private static final int MAX_CAS_RETRIES = 100;
    private static final DefaultRedisScript<Long> COMPARE_AND_SET = new DefaultRedisScript<>(
            "local current = redis.call('get', KEYS[1]) "
                    + "if not current or current ~= ARGV[1] then return 0 end "
                    + "redis.call('set', KEYS[1], ARGV[2], 'EX', ARGV[3]) "
                    + "return 1",
            Long.class
    );

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;
    private final PostCallInterestAnalysisProperties properties;

    /** Redis 분석 저장소 구성 */
    public PostCallInterestAnalysisStore(
            StringRedisTemplate redisTemplate,
            ObjectMapper objectMapper,
            PostCallInterestAnalysisProperties properties
    ) {
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
        this.properties = properties;
    }

    /** 분석 상태 최초 저장 */
    public boolean createIfAbsent(PostCallInterestAnalysisState state) {
        try {
            Boolean created = redisTemplate.opsForValue().setIfAbsent(
                    key(state.callRoomId()),
                    serialize(state),
                    properties.ttl()
            );
            return Boolean.TRUE.equals(created);
        } catch (DataAccessException exception) {
            throw storageFailure();
        }
    }

    /** 분석 상태 조회 */
    public Optional<PostCallInterestAnalysisState> find(Integer callRoomId) {
        try {
            return Optional.ofNullable(redisTemplate.opsForValue().get(key(callRoomId)))
                    .map(this::deserialize);
        } catch (DataAccessException exception) {
            throw storageFailure();
        }
    }

    /** 조건부 분석 상태 원자 갱신 */
    public Optional<PostCallInterestAnalysisState> updateIf(
            Integer callRoomId,
            Predicate<PostCallInterestAnalysisState> condition,
            Function<PostCallInterestAnalysisState, PostCallInterestAnalysisState> mutation
    ) {
        for (int attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
            String currentPayload = findPayload(callRoomId)
                    .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
            PostCallInterestAnalysisState current = deserialize(currentPayload);
            if (!condition.test(current)) {
                return Optional.empty();
            }

            PostCallInterestAnalysisState updated = mutation.apply(current);
            if (compareAndSet(callRoomId, currentPayload, serialize(updated))) {
                return Optional.of(updated);
            }
        }
        throw storageFailure();
    }

    /** 분석 상태 삭제 */
    public boolean delete(Integer callRoomId) {
        try {
            return Boolean.TRUE.equals(redisTemplate.delete(key(callRoomId)));
        } catch (DataAccessException exception) {
            throw storageFailure();
        }
    }

    /** Redis 원문 조회 */
    private Optional<String> findPayload(Integer callRoomId) {
        try {
            return Optional.ofNullable(redisTemplate.opsForValue().get(key(callRoomId)));
        } catch (DataAccessException exception) {
            throw storageFailure();
        }
    }

    /** Redis 상태 비교 후 저장 */
    private boolean compareAndSet(Integer callRoomId, String expectedPayload, String updatedPayload) {
        try {
            Long saved = redisTemplate.execute(
                    COMPARE_AND_SET,
                    List.of(key(callRoomId)),
                    expectedPayload,
                    updatedPayload,
                    String.valueOf(properties.ttl().toSeconds())
            );
            return Long.valueOf(1L).equals(saved);
        } catch (DataAccessException exception) {
            throw storageFailure();
        }
    }

    /** 분석 상태 직렬화 */
    private String serialize(PostCallInterestAnalysisState state) {
        try {
            return objectMapper.writeValueAsString(state);
        } catch (Exception exception) {
            throw storageFailure();
        }
    }

    /** 분석 상태 역직렬화 */
    private PostCallInterestAnalysisState deserialize(String payload) {
        try {
            PostCallInterestAnalysisState state = objectMapper.readValue(
                    payload,
                    PostCallInterestAnalysisState.class
            );
            if (state == null || state.callRoomId() == null || state.childId() == null
                    || state.status() == null || state.candidates() == null) {
                throw storageFailure();
            }
            return state;
        } catch (BusinessException exception) {
            throw exception;
        } catch (Exception exception) {
            throw storageFailure();
        }
    }

    /** 통화별 Redis 키 생성 */
    private String key(Integer callRoomId) {
        if (callRoomId == null || callRoomId <= 0) {
            throw new IllegalArgumentException("callRoomId must be positive");
        }
        return KEY_PREFIX + callRoomId;
    }

    /** Redis 저장 오류 생성 */
    private BusinessException storageFailure() {
        return new BusinessException(
                ErrorCode.INTERNAL_SERVER_ERROR,
                "Interest analysis temporary storage is unavailable"
        );
    }
}
