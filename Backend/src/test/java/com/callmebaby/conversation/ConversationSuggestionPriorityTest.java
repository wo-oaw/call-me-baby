package com.callmebaby.conversation;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.callroom.service.CallRoomRedisService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ConversationSuggestionPriorityTest {
    private static final int CALL_ROOM_ID = 901;
    private static final int CHILD_ID = 7;
    private static final int PARENT_ID = 1;

    private MutableClock clock;
    private ConversationSuggestionService service;

    @BeforeEach
    void setUp() {
        CallRoomRepository callRoomRepository = mock(CallRoomRepository.class);
        when(callRoomRepository.findByIdAndChild_Parent_Id(CALL_ROOM_ID, PARENT_ID))
                .thenReturn(Optional.of(mock(CallRoom.class)));
        clock = new MutableClock(Instant.parse("2026-08-06T00:00:00Z"));
        service = new ConversationSuggestionService(
                callRoomRepository,
                atomicRedisService(),
                JsonMapper.builder().build(),
                mock(AiTopicClient.class),
                mock(ConversationSuggestionEventBroker.class),
                clock
        );
    }

    @Test
    void newestDirectTopicWinsOverSemanticCandidate() {
        AiTopicClient.AnalyzeEventResult analysis = new AiTopicClient.AnalyzeEventResult(
                false,
                "evt-priority",
                List.of(
                        topic("SPACE", "우주", "SEMANTIC", "POSITIVE", "우주가 좋아", 0.91),
                        topic("DINOSAURS", "공룡", "STRONG_DIRECT", "UNKNOWN", "티라노가 좋아", null)
                )
        );

        ConversationSuggestionService.SuggestionResponse saved = service
                .saveTopicConfirmations(CALL_ROOM_ID, CHILD_ID, analysis)
                .getFirst();

        assertThat(saved.topicKey()).isEqualTo("DINOSAURS");
        assertThat(saved.matchType()).isEqualTo("STRONG_DIRECT");
        assertThat(saved.priority()).isEqualTo(300);
        assertThat(saved.evidenceText()).isEqualTo("티라노가 좋아");
    }

    @Test
    void legacyDirectTopicKeepsPriorityDuringRollingDeployment() {
        ConversationSuggestionService.SuggestionResponse saved = service
                .saveTopicConfirmations(
                        CALL_ROOM_ID,
                        CHILD_ID,
                        analysis("evt-legacy", topic(
                                "DINOSAURS", "공룡", "DIRECT", "UNKNOWN", "공룡", null
                        ))
                )
                .getFirst();

        assertThat(saved.matchType()).isEqualTo("DIRECT");
        assertThat(saved.priority()).isEqualTo(300);
    }

    @Test
    void duplicateTopicRefreshesEvidenceAndExpiresTwentySecondsLater() {
        ConversationSuggestionService.SuggestionResponse first = service
                .saveTopicConfirmations(
                        CALL_ROOM_ID,
                        CHILD_ID,
                        analysis("evt-1", topic(
                                "DINOSAURS", "공룡", "STRONG_DIRECT", "UNKNOWN", "공룡", null
                        ))
                )
                .getFirst();
        clock.advance(Duration.ofSeconds(10));

        ConversationSuggestionService.SuggestionResponse refreshed = service
                .saveTopicConfirmations(
                        CALL_ROOM_ID,
                        CHILD_ID,
                        analysis("evt-2", topic(
                                "DINOSAURS", "공룡", "STRONG_DIRECT", "POSITIVE", "티라노가 제일 좋아", null
                        ))
                )
                .getFirst();

        assertThat(refreshed.suggestionId()).isEqualTo(first.suggestionId());
        assertThat(refreshed.evidenceText()).isEqualTo("티라노가 제일 좋아");
        assertThat(refreshed.priority()).isEqualTo(330);
        assertThat(refreshed.expiresAt()).isEqualTo(clock.instant().plusSeconds(20));

        clock.advance(Duration.ofSeconds(20));
        assertThat(service.getAvailable(PARENT_ID, CALL_ROOM_ID).items()).isEmpty();
    }

    @Test
    void exposedTopicDoesNotExpire() {
        ConversationSuggestionService.SuggestionResponse saved = service
                .saveTopicConfirmations(
                        CALL_ROOM_ID,
                        CHILD_ID,
                        analysis("evt-exposed", topic(
                                "DINOSAURS", "공룡", "STRONG_DIRECT", "UNKNOWN", "공룡", null
                        ))
                )
                .getFirst();

        ConversationSuggestionService.SuggestionResponse exposed = service.markExposed(
                PARENT_ID,
                CALL_ROOM_ID,
                saved.suggestionId()
        );
        clock.advance(Duration.ofSeconds(30));

        assertThat(exposed.exposedAt()).isNotNull();
        assertThat(exposed.expiresAt()).isNull();
        assertThat(service.getAvailable(PARENT_ID, CALL_ROOM_ID).items())
                .extracting(ConversationSuggestionService.SuggestionResponse::suggestionId)
                .containsExactly(saved.suggestionId());
    }

    private AiTopicClient.AnalyzeEventResult analysis(
            String eventId,
            AiTopicClient.TopicCandidate topic
    ) {
        return new AiTopicClient.AnalyzeEventResult(false, eventId, List.of(topic));
    }

    private AiTopicClient.TopicCandidate topic(
            String topicKey,
            String topicName,
            String matchType,
            String preference,
            String evidenceText,
            Double semanticSimilarity
    ) {
        return new AiTopicClient.TopicCandidate(
                topicKey,
                topicName,
                true,
                List.of("STRONG_DIRECT", "DIRECT").contains(matchType)
                        ? "DIRECT_MATCH"
                        : "HIGH_SEMANTIC_SIMILARITY",
                topicName + " 이야기를 더 이어가 볼까요?",
                List.of(matchType),
                preference,
                "NEW_UNRELATED",
                new AiTopicClient.TopicEvidence(
                        evidenceText,
                        semanticSimilarity == null ? null : BigDecimal.valueOf(semanticSimilarity),
                        List.of(),
                        1
                )
        );
    }

    private CallRoomRedisService atomicRedisService() {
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
        return redisService;
    }

    private static final class MutableClock extends Clock {
        private Instant instant;

        private MutableClock(Instant instant) {
            this.instant = instant;
        }

        private void advance(Duration duration) {
            instant = instant.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
