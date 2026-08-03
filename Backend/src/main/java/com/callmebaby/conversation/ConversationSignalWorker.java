package com.callmebaby.conversation;

import java.time.Clock;
import java.time.Instant;
import java.util.concurrent.TimeUnit;

import com.callmebaby.conversation.ConversationSignalQueue.QueuedSignal;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 대화 제안 신호 큐 Worker */
@Component
@ConditionalOnProperty(
        prefix = "app.conversation-signal-queue",
        name = "enabled",
        havingValue = "true"
)
public class ConversationSignalWorker {
    private static final Logger log = LoggerFactory.getLogger(ConversationSignalWorker.class);

    private final ConversationSignalQueue queue;
    private final ConversationSignalProcessor processor;
    private final ConversationSignalQueueProperties properties;
    private final Clock clock;

    /** 운영 Worker 구성 */
    public ConversationSignalWorker(
            ConversationSignalQueue queue,
            ConversationSignalProcessor processor,
            ConversationSignalQueueProperties properties
    ) {
        this(queue, processor, properties, Clock.systemUTC());
    }

    /** 테스트 가능 Worker 구성 */
    ConversationSignalWorker(
            ConversationSignalQueue queue,
            ConversationSignalProcessor processor,
            ConversationSignalQueueProperties properties,
            Clock clock
    ) {
        this.queue = queue;
        this.processor = processor;
        this.properties = properties;
        this.clock = clock;
    }

    /** 대기 신호 주기 처리 */
    @Scheduled(
            fixedDelayString = "${app.conversation-signal-queue.poll-delay:500ms}",
            initialDelayString = "${app.conversation-signal-queue.poll-delay:500ms}"
    )
    public void poll() {
        try {
            queue.read().forEach(this::process);
        } catch (RuntimeException exception) {
            log.warn(
                    "event=conversation_signal_poll_failed errorType={}",
                    exception.getClass().getSimpleName()
            );
        }
    }

    /** 단일 신호 처리 */
    private void process(QueuedSignal queuedSignal) {
        ConversationSignalEvent event = queuedSignal.event();
        Instant now = clock.instant();
        if (event.availableAt().isAfter(now)) {
            return;
        }

        long startedAt = System.nanoTime();
        try {
            processor.process(event);
            queue.acknowledge(queuedSignal);
            log.info(
                    "event=conversation_signal_processed signalId={} signalType={} callRoomId={} "
                            + "suggestionId={} attempt={} durationMs={}",
                    event.eventId(),
                    event.type(),
                    event.callRoomId(),
                    event.suggestionId(),
                    event.attempt(),
                    elapsedMillis(startedAt)
            );
        } catch (RuntimeException exception) {
            handleFailure(queuedSignal, event, exception, startedAt, now);
        }
    }

    /** 신호 실패 재시도 처리 */
    private void handleFailure(
            QueuedSignal queuedSignal,
            ConversationSignalEvent event,
            RuntimeException exception,
            long startedAt,
            Instant now
    ) {
        if (event.attempt() + 1 < properties.maxAttempts()) {
            ConversationSignalEvent next = event.nextAttempt(properties.retryBackoff(), now);
            queue.retry(queuedSignal, next);
            log.warn(
                    "event=conversation_signal_retry signalId={} signalType={} callRoomId={} "
                            + "suggestionId={} nextAttempt={} durationMs={} errorType={}",
                    event.eventId(),
                    event.type(),
                    event.callRoomId(),
                    event.suggestionId(),
                    next.attempt(),
                    elapsedMillis(startedAt),
                    exception.getClass().getSimpleName()
            );
            return;
        }

        queue.deadLetter(queuedSignal, exception);
        log.error(
                "event=conversation_signal_dead_lettered signalId={} signalType={} callRoomId={} "
                        + "suggestionId={} attempt={} durationMs={} errorType={}",
                event.eventId(),
                event.type(),
                event.callRoomId(),
                event.suggestionId(),
                event.attempt(),
                elapsedMillis(startedAt),
                exception.getClass().getSimpleName()
        );
    }

    /** 처리 시간 밀리초 계산 */
    private long elapsedMillis(long startedAt) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
    }
}
