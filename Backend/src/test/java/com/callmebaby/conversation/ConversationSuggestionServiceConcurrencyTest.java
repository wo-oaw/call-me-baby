package com.callmebaby.conversation;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.callroom.service.CallRoomRedisService;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** 통화방별 추천 병렬 처리 검증 */
class ConversationSuggestionServiceConcurrencyTest {
    private static final int PARENT_ID = 1;
    private static final int FIRST_CALL_ROOM_ID = 313;
    private static final int SECOND_CALL_ROOM_ID = 314;

    @Test
    // 지연된 다른 통화방 노출 격리 검증
    void exposesDifferentCallRoomsWithoutGlobalLockWait() throws Exception {
        CountDownLatch firstRequestEntered = new CountDownLatch(1);
        CountDownLatch releaseFirstRequest = new CountDownLatch(1);
        CallRoomRedisService redisService = atomicRedisService(
                firstRequestEntered,
                releaseFirstRequest
        );
        CallRoomRepository callRoomRepository = mock(CallRoomRepository.class);
        when(callRoomRepository.findByIdAndChild_Parent_Id(anyInt(), anyInt()))
                .thenReturn(Optional.of(mock(CallRoom.class)));

        ObjectMapper objectMapper = JsonMapper.builder().build();
        ConversationSuggestionService service = new ConversationSuggestionService(
                callRoomRepository,
                redisService,
                objectMapper,
                mock(ConversationSuggestionEventBroker.class),
                Clock.fixed(Instant.parse("2026-08-03T00:00:00Z"), ZoneOffset.UTC)
        );
        String firstSuggestionId = saveSuggestion(service, FIRST_CALL_ROOM_ID, "first-event");
        String secondSuggestionId = saveSuggestion(service, SECOND_CALL_ROOM_ID, "second-event");

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<ConversationSuggestionService.SuggestionResponse> first = executor.submit(() ->
                    service.markExposed(PARENT_ID, FIRST_CALL_ROOM_ID, firstSuggestionId)
            );
            assertThat(firstRequestEntered.await(1, TimeUnit.SECONDS)).isTrue();

            Future<ConversationSuggestionService.SuggestionResponse> second = executor.submit(() ->
                    service.markExposed(PARENT_ID, SECOND_CALL_ROOM_ID, secondSuggestionId)
            );
            ConversationSuggestionService.SuggestionResponse secondResponse = second.get(1, TimeUnit.SECONDS);
            assertThat(secondResponse.suggestionId()).isEqualTo(secondSuggestionId);

            releaseFirstRequest.countDown();
            assertThat(first.get(1, TimeUnit.SECONDS).suggestionId()).isEqualTo(firstSuggestionId);
        } finally {
            releaseFirstRequest.countDown();
            executor.shutdownNow();
        }
    }

    // 테스트 추천 저장
    private String saveSuggestion(
            ConversationSuggestionService service,
            Integer callRoomId,
            String eventId
    ) {
        AiTopicClient.AnalyzeEventResult analysis = new AiTopicClient.AnalyzeEventResult(
                false,
                eventId,
                List.of(new AiTopicClient.TopicCandidate(
                        "DINOSAURS",
                        "공룡",
                        true,
                        "SUPPORTED_TOPIC",
                        "공룡 이야기를 더 이어가 볼까요"
                ))
        );
        return service.saveTopicConfirmations(callRoomId, 7, analysis).getFirst().suggestionId();
    }

    // Redis CAS 저장소 모사
    private CallRoomRedisService atomicRedisService(
            CountDownLatch firstRequestEntered,
            CountDownLatch releaseFirstRequest
    ) {
        CallRoomRedisService redisService = mock(CallRoomRedisService.class);
        ConcurrentHashMap<Integer, AtomicReference<String>> payloads = new ConcurrentHashMap<>();
        when(redisService.findSuggestions(anyInt())).thenAnswer(invocation ->
                Optional.ofNullable(payloads
                        .computeIfAbsent(invocation.getArgument(0), ignored -> new AtomicReference<>())
                        .get())
        );
        when(redisService.compareAndSetSuggestions(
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
        when(redisService.compareAndSetSuggestionsAndEnqueue(
                anyInt(),
                org.mockito.ArgumentMatchers.<Optional<String>>any(),
                anyString(),
                anyString()
        )).thenAnswer(invocation -> {
            Integer callRoomId = invocation.getArgument(0);
            if (callRoomId.equals(FIRST_CALL_ROOM_ID)) {
                firstRequestEntered.countDown();
                releaseFirstRequest.await(5, TimeUnit.SECONDS);
            }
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
        return redisService;
    }

}
