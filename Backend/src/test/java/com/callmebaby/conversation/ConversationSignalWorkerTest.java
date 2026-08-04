package com.callmebaby.conversation;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import com.callmebaby.conversation.ConversationSignalQueue.QueuedSignal;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.connection.stream.RecordId;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 대화 제안 신호 Worker 테스트 */
class ConversationSignalWorkerTest {
    private static final Instant NOW = Instant.parse("2026-08-04T00:00:00Z");

    private ConversationSignalQueue queue;
    private ConversationSignalProcessor processor;
    private ConversationSignalWorker worker;

    /** 테스트 Worker 준비 */
    @BeforeEach
    void setUp() {
        queue = mock(ConversationSignalQueue.class);
        processor = mock(ConversationSignalProcessor.class);
        ConversationSignalQueueProperties properties = new ConversationSignalQueueProperties(
                true,
                Duration.ofMillis(500),
                Duration.ofSeconds(1),
                20,
                3,
                10_000
        );
        worker = new ConversationSignalWorker(
                queue,
                processor,
                properties,
                Clock.fixed(NOW, ZoneOffset.UTC)
        );
    }

    /** 처리 성공 신호 확인 */
    @Test
    void acknowledgesProcessedSignal() {
        QueuedSignal queued = queued(event(0, NOW));
        when(queue.read()).thenReturn(List.of(queued));

        worker.poll();

        verify(processor).process(queued.event());
        verify(queue).acknowledge(queued);
    }

    /** 재시도 대기 신호 확인 */
    @Test
    void keepsFutureSignalPending() {
        QueuedSignal queued = queued(event(1, NOW.plusSeconds(1)));
        when(queue.read()).thenReturn(List.of(queued));

        worker.poll();

        verify(processor, never()).process(any());
        verify(queue, never()).acknowledge(any());
    }

    /** 일시 실패 재시도 확인 */
    @Test
    void retriesTransientFailureWithBackoff() {
        QueuedSignal queued = queued(event(0, NOW));
        when(queue.read()).thenReturn(List.of(queued));
        org.mockito.Mockito.doThrow(new RuntimeException("temporary"))
                .when(processor).process(queued.event());

        worker.poll();

        org.mockito.ArgumentCaptor<ConversationSignalEvent> captor =
                org.mockito.ArgumentCaptor.forClass(ConversationSignalEvent.class);
        verify(queue).retry(org.mockito.ArgumentMatchers.eq(queued), captor.capture());
        assertThat(captor.getValue().attempt()).isEqualTo(1);
        assertThat(captor.getValue().availableAt()).isEqualTo(NOW.plusSeconds(1));
    }

    /** 최대 실패 격리 확인 */
    @Test
    void deadLettersExhaustedFailure() {
        QueuedSignal queued = queued(event(2, NOW));
        RuntimeException failure = new RuntimeException("permanent");
        when(queue.read()).thenReturn(List.of(queued));
        org.mockito.Mockito.doThrow(failure).when(processor).process(queued.event());

        worker.poll();

        verify(queue).deadLetter(queued, failure);
        verify(queue, never()).retry(any(), any());
    }

    /** 테스트 Redis 신호 생성 */
    private QueuedSignal queued(ConversationSignalEvent event) {
        return new QueuedSignal(RecordId.of("1-0"), "{}", event);
    }

    /** 테스트 선택 신호 생성 */
    private ConversationSignalEvent event(int attempt, Instant availableAt) {
        return new ConversationSignalEvent(
                "decision:sug_abc",
                ConversationSignalEvent.SignalType.DECISION,
                15,
                7,
                "sug_abc",
                "DINOSAURS",
                "stt-001",
                AiTopicClient.RealtimeDecision.CONTINUE,
                attempt,
                availableAt
        );
    }
}
