package com.callmebaby.conversation;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

import com.callmebaby.callroom.service.CallRoomRedisKeyPolicy;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.connection.stream.Consumer;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.connection.stream.ReadOffset;
import org.springframework.data.redis.connection.stream.RecordId;
import org.springframework.data.redis.connection.stream.StreamOffset;
import org.springframework.data.redis.connection.stream.StreamReadOptions;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StreamOperations;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/** Redis 대화 제안 신호 큐 */
@Service
public class ConversationSignalQueue {
    private static final Logger log = LoggerFactory.getLogger(ConversationSignalQueue.class);
    private static final String GROUP_NAME = "conversation-signal-workers";
    private static final String CONSUMER_NAME = "conversation-signal-worker";
    private static final DefaultRedisScript<Long> ACKNOWLEDGE_AND_DELETE = new DefaultRedisScript<>(
            "local acknowledged = redis.call('xack', KEYS[1], ARGV[1], ARGV[2]) "
                    + "if acknowledged == 1 then redis.call('xdel', KEYS[1], ARGV[2]) end "
                    + "return acknowledged",
            Long.class
    );

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;
    private final CallRoomRedisKeyPolicy keyPolicy;
    private final ConversationSignalQueueProperties properties;
    private final AtomicBoolean groupReady = new AtomicBoolean(false);

    /** Redis 신호 큐 구성 */
    public ConversationSignalQueue(
            StringRedisTemplate redisTemplate,
            ObjectMapper objectMapper,
            CallRoomRedisKeyPolicy keyPolicy,
            ConversationSignalQueueProperties properties
    ) {
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
        this.keyPolicy = keyPolicy;
        this.properties = properties;
    }

    /** 처리 대기 신호 조회 */
    @SuppressWarnings("unchecked")
    public List<QueuedSignal> read() {
        try {
            ensureGroup();
            StreamOperations<String, Object, Object> operations =
                    redisTemplate.<Object, Object>opsForStream();
            List<MapRecord<String, Object, Object>> pendingRecords = operations.read(
                    Consumer.from(GROUP_NAME, CONSUMER_NAME),
                    StreamReadOptions.empty().count(properties.batchSize()),
                    StreamOffset.create(keyPolicy.conversationSignalStreamKey(), ReadOffset.from("0"))
            );
            List<MapRecord<String, Object, Object>> records = new ArrayList<>();
            if (pendingRecords != null) {
                records.addAll(pendingRecords);
            }
            long remainingCount = properties.batchSize() - records.size();
            if (remainingCount > 0) {
                List<MapRecord<String, Object, Object>> newRecords = operations.read(
                        Consumer.from(GROUP_NAME, CONSUMER_NAME),
                        StreamReadOptions.empty().count(remainingCount),
                        StreamOffset.create(
                                keyPolicy.conversationSignalStreamKey(),
                                ReadOffset.lastConsumed()
                        )
                );
                if (newRecords != null) {
                    records.addAll(newRecords);
                }
            }
            return deserialize(records);
        } catch (DataAccessException exception) {
            groupReady.set(false);
            throw storageFailure();
        }
    }

    /** 신호 처리 완료 */
    public void acknowledge(QueuedSignal queuedSignal) {
        try {
            redisTemplate.execute(
                    ACKNOWLEDGE_AND_DELETE,
                    List.of(keyPolicy.conversationSignalStreamKey()),
                    GROUP_NAME,
                    queuedSignal.recordId().getValue()
            );
        } catch (DataAccessException exception) {
            throw storageFailure();
        }
    }

    /** 신호 재시도 저장 */
    public void retry(QueuedSignal queuedSignal, ConversationSignalEvent nextEvent) {
        try {
            add(keyPolicy.conversationSignalStreamKey(), serialize(nextEvent));
            acknowledge(queuedSignal);
        } catch (DataAccessException exception) {
            throw storageFailure();
        }
    }

    /** 최종 실패 신호 저장 */
    public void deadLetter(QueuedSignal queuedSignal, RuntimeException failure) {
        try {
            Map<String, String> fields = Map.of(
                    "payload", queuedSignal.payload(),
                    "errorType", failure.getClass().getSimpleName(),
                    "failedAt", Instant.now().toString()
            );
            redisTemplate.opsForStream().add(
                    keyPolicy.conversationSignalDeadStreamKey(),
                    fields
            );
            trim(keyPolicy.conversationSignalDeadStreamKey());
            acknowledge(queuedSignal);
        } catch (DataAccessException exception) {
            throw storageFailure();
        }
    }

    /** Redis 소비자 그룹 준비 */
    private void ensureGroup() {
        if (groupReady.get()) {
            return;
        }
        try {
            redisTemplate.execute((RedisCallback<Object>) connection -> connection.execute(
                    "XGROUP",
                    bytes("CREATE"),
                    bytes(keyPolicy.conversationSignalStreamKey()),
                    bytes(GROUP_NAME),
                    bytes("0-0"),
                    bytes("MKSTREAM")
            ));
            groupReady.set(true);
        } catch (DataAccessException exception) {
            if (isBusyGroup(exception)) {
                groupReady.set(true);
                return;
            }
            throw exception;
        }
    }

    /** Redis 레코드 역직렬화 */
    private List<QueuedSignal> deserialize(List<MapRecord<String, Object, Object>> records) {
        if (records == null || records.isEmpty()) {
            return List.of();
        }
        List<QueuedSignal> queuedSignals = new ArrayList<>();
        for (MapRecord<String, Object, Object> record : records) {
            Object rawPayload = record.getValue().get("payload");
            if (!(rawPayload instanceof String payload) || payload.isBlank()) {
                discardInvalid(record.getId(), String.valueOf(rawPayload));
                continue;
            }
            try {
                queuedSignals.add(new QueuedSignal(
                        record.getId(),
                        payload,
                        objectMapper.readValue(payload, ConversationSignalEvent.class)
                ));
            } catch (Exception exception) {
                discardInvalid(record.getId(), payload);
            }
        }
        return List.copyOf(queuedSignals);
    }

    /** 잘못된 신호 실패 큐 이동 */
    private void discardInvalid(RecordId recordId, String payload) {
        QueuedSignal invalid = new QueuedSignal(recordId, payload, null);
        deadLetter(invalid, new IllegalArgumentException("invalid conversation signal payload"));
        log.warn("event=conversation_signal_invalid recordId={}", recordId.getValue());
    }

    /** 신호 스트림 추가 */
    private void add(String streamKey, String payload) {
        redisTemplate.opsForStream().add(streamKey, Map.of("payload", payload));
    }

    /** 신호 스트림 길이 제한 */
    private void trim(String streamKey) {
        redisTemplate.opsForStream().trim(
                streamKey,
                properties.deadLetterMaxLength(),
                true
        );
    }

    /** 신호 직렬화 */
    private String serialize(ConversationSignalEvent event) {
        try {
            return objectMapper.writeValueAsString(event);
        } catch (Exception exception) {
            throw storageFailure();
        }
    }

    /** 소비자 그룹 중복 확인 */
    private boolean isBusyGroup(DataAccessException exception) {
        String message = exception.getMessage();
        return message != null && message.contains("BUSYGROUP");
    }

    /** Redis 명령 인자 변환 */
    private byte[] bytes(String value) {
        return value.getBytes(StandardCharsets.UTF_8);
    }

    /** 큐 저장 오류 생성 */
    private BusinessException storageFailure() {
        return new BusinessException(
                ErrorCode.INTERNAL_SERVER_ERROR,
                "Conversation signal queue is unavailable"
        );
    }

    /** Redis 대기 신호 */
    public record QueuedSignal(
            RecordId recordId,
            String payload,
            ConversationSignalEvent event
    ) {
    }
}
