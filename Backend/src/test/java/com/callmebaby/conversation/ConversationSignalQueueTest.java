package com.callmebaby.conversation;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import com.callmebaby.callroom.service.CallRoomRedisKeyPolicy;
import com.callmebaby.conversation.ConversationSignalQueue.QueuedSignal;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.connection.stream.RecordId;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import tools.jackson.databind.json.JsonMapper;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 대화 제안 Redis 큐 테스트 */
class ConversationSignalQueueTest {
    private StringRedisTemplate redisTemplate;
    private ConversationSignalQueue queue;

    /** 테스트 큐 준비 */
    @BeforeEach
    void setUp() {
        redisTemplate = mock(StringRedisTemplate.class);
        CallRoomRedisKeyPolicy keyPolicy = mock(CallRoomRedisKeyPolicy.class);
        when(keyPolicy.conversationSignalStreamKey()).thenReturn("conversation:signals");
        when(keyPolicy.conversationSignalDeadStreamKey()).thenReturn("conversation:signals:dead");
        ConversationSignalQueueProperties properties = new ConversationSignalQueueProperties(
                true,
                Duration.ofMillis(500),
                Duration.ofSeconds(1),
                20,
                3,
                10_000
        );
        queue = new ConversationSignalQueue(
                redisTemplate,
                JsonMapper.builder().build(),
                keyPolicy,
                properties
        );
    }

    /** 처리 완료 신호 ACK와 삭제 원자 실행 확인 */
    @Test
    void acknowledgesAndDeletesProcessedSignalAtomically() {
        ConversationSignalEvent event = ConversationSignalEvent.exposure(
                15,
                7,
                "sug_abc",
                "DINOSAURS",
                "stt-001",
                Instant.parse("2026-08-04T00:00:00Z")
        );
        QueuedSignal queuedSignal = new QueuedSignal(
                RecordId.of("1-0"),
                "{}",
                event
        );

        queue.acknowledge(queuedSignal);

        verify(redisTemplate).execute(
                org.mockito.ArgumentMatchers.<RedisScript<Long>>any(),
                eq(List.of("conversation:signals")),
                eq("conversation-signal-workers"),
                eq("1-0")
        );
    }
}
