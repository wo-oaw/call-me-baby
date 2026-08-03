package com.callmebaby.interest.service;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import com.callmebaby.interest.config.PostCallInterestAnalysisProperties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.data.redis.core.script.RedisScript;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 관심사 분석 Redis 저장소 테스트 */
class PostCallInterestAnalysisStoreTest {
    private StringRedisTemplate redisTemplate;
    private ValueOperations<String, String> valueOperations;
    private ObjectMapper objectMapper;
    private PostCallInterestAnalysisStore store;

    /** 테스트 대상 준비 */
    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        redisTemplate = mock(StringRedisTemplate.class);
        valueOperations = mock(ValueOperations.class);
        objectMapper = JsonMapper.builder().build();
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        store = new PostCallInterestAnalysisStore(
                redisTemplate,
                objectMapper,
                new PostCallInterestAnalysisProperties(7200)
        );
    }

    /** 임시 상태 TTL 저장 확인 */
    @Test
    void createsTemporaryStateWithConfiguredTtl() {
        PostCallInterestAnalysisState state = pendingState();
        when(valueOperations.setIfAbsent(
                eq("call:interest-analysis:15"),
                anyString(),
                eq(Duration.ofHours(2))
        )).thenReturn(true);

        boolean created = store.createIfAbsent(state);

        assertThat(created).isTrue();
        verify(valueOperations).setIfAbsent(
                eq("call:interest-analysis:15"),
                anyString(),
                eq(Duration.ofHours(2))
        );
    }

    /** 원자 상태 전환 확인 */
    @Test
    @SuppressWarnings("unchecked")
    void updatesStateWithCompareAndSet() throws Exception {
        PostCallInterestAnalysisState state = pendingState();
        String payload = objectMapper.writeValueAsString(state);
        when(valueOperations.get("call:interest-analysis:15")).thenReturn(payload);
        when(redisTemplate.execute(
                any(RedisScript.class),
                eq(List.of("call:interest-analysis:15")),
                eq(payload),
                anyString(),
                eq("7200")
        )).thenReturn(1L);

        var updated = store.updateIf(
                15,
                current -> current.status() == PostCallInterestAnalysisStatus.PENDING,
                current -> current.start(Instant.parse("2026-08-03T00:00:01Z"))
        );

        assertThat(updated).isPresent();
        assertThat(updated.orElseThrow().status())
                .isEqualTo(PostCallInterestAnalysisStatus.RUNNING);
    }

    /** 대기 분석 상태 생성 */
    private PostCallInterestAnalysisState pendingState() {
        return PostCallInterestAnalysisState.pending(
                15,
                7,
                Instant.parse("2026-08-03T00:00:00Z")
        );
    }
}
