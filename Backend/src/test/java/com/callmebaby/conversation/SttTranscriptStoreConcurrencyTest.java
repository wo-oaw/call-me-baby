package com.callmebaby.conversation;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.IntStream;

import com.callmebaby.callroom.service.CallRoomRedisService;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** STT 원자 저장 동시성 검증 */
class SttTranscriptStoreConcurrencyTest {
    private static final int CALL_ROOM_ID = 313;
    private static final int EVENT_COUNT = 100;

    @Test
    // 동일 통화방 동시 발화 저장 검증
    void storesAllConcurrentEventsWithoutLostUpdates() throws Exception {
        CallRoomRedisService redisService = mock(CallRoomRedisService.class);
        ConcurrentHashMap<Integer, AtomicReference<String>> payloads = new ConcurrentHashMap<>();
        when(redisService.findStt(anyInt())).thenAnswer(invocation ->
                Optional.ofNullable(payloads
                        .computeIfAbsent(invocation.getArgument(0), ignored -> new AtomicReference<>())
                        .get())
        );
        when(redisService.compareAndSetStt(
                anyInt(),
                org.mockito.ArgumentMatchers.<Optional<String>>any(),
                anyString()
        )).thenAnswer(invocation -> {
            Integer callRoomId = invocation.getArgument(0);
            Optional<String> expected = invocation.getArgument(1);
            String updated = invocation.getArgument(2);
            AtomicReference<String> stored = payloads.computeIfAbsent(
                    callRoomId,
                    ignored -> new AtomicReference<>()
            );
            String current = stored.get();
            if (!Objects.equals(current, expected.orElse(null))) {
                return false;
            }
            return stored.compareAndSet(current, updated);
        });

        ObjectMapper objectMapper = JsonMapper.builder().build();
        SttTranscriptStore store = new SttTranscriptStore(redisService, objectMapper);
        ExecutorService executor = Executors.newFixedThreadPool(16);
        try {
            List<Callable<Void>> tasks = new ArrayList<>();
            IntStream.range(0, EVENT_COUNT).forEach(index -> tasks.add(() -> {
                store.save(CALL_ROOM_ID, new SttTranscriptStore.SttTranscriptEvent(
                        "event-" + index,
                        7,
                        index,
                        "CHILD",
                        "발화 " + index
                ));
                return null;
            }));

            List<Future<Void>> results = executor.invokeAll(tasks);
            for (Future<Void> result : results) {
                result.get();
            }
        } finally {
            executor.shutdownNow();
        }

        List<SttTranscriptStore.SttTranscriptEvent> stored = store.findTranscript(CALL_ROOM_ID);
        assertThat(stored).hasSize(EVENT_COUNT);
        assertThat(stored).extracting(SttTranscriptStore.SttTranscriptEvent::utteranceIndex)
                .containsExactlyElementsOf(IntStream.range(0, EVENT_COUNT).boxed().toList());
    }
}
