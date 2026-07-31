package com.callmebaby.conversation;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

import com.callmebaby.callroom.service.CallRoomRedisService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class CallTranscriptStoreTest {
    private final Map<Integer, String> payloads = new HashMap<>();
    private CallTranscriptStore store;

    @BeforeEach
    void setUp() {
        CallRoomRedisService redisService = mock(CallRoomRedisService.class);
        when(redisService.findStt(anyInt()))
                .thenAnswer(invocation -> Optional.ofNullable(payloads.get(invocation.getArgument(0))));
        doAnswer(invocation -> {
            payloads.put(invocation.getArgument(0), invocation.getArgument(1));
            return null;
        }).when(redisService).saveStt(anyInt(), anyString());
        store = new CallTranscriptStore(redisService, new ObjectMapper());
    }

    @Test
    void storesUtterancesInIndexOrder() {
        store.save(15, utterance("event-2", 2, CallTranscriptStore.Speaker.PARENT, "그랬구나"));
        store.save(15, utterance("event-1", 1, CallTranscriptStore.Speaker.CHILD, "공룡을 그렸어"));

        assertThat(store.findAll(15))
                .extracting(CallTranscriptStore.Utterance::utteranceIndex)
                .containsExactly(1, 2);
    }

    @Test
    void treatsSameUtteranceAsDuplicate() {
        CallTranscriptStore.Utterance utterance =
                utterance("event-1", 1, CallTranscriptStore.Speaker.CHILD, "공룡을 그렸어");

        assertThat(store.save(15, utterance).duplicate()).isFalse();
        assertThat(store.save(15, utterance).duplicate()).isTrue();
        assertThat(store.findAll(15)).hasSize(1);
    }

    @Test
    void rejectsConflictingUtteranceIndex() {
        store.save(15, utterance("event-1", 1, CallTranscriptStore.Speaker.CHILD, "공룡을 그렸어"));

        assertThatThrownBy(() -> store.save(
                15,
                utterance("event-2", 1, CallTranscriptStore.Speaker.CHILD, "다른 발화")
        ))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).errorCode())
                        .isEqualTo(ErrorCode.DUPLICATE_RESOURCE));
    }

    private CallTranscriptStore.Utterance utterance(
            String eventId,
            int utteranceIndex,
            CallTranscriptStore.Speaker speaker,
            String text
    ) {
        return new CallTranscriptStore.Utterance(eventId, utteranceIndex, speaker, text);
    }
}
