package com.callmebaby.conversation;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

import com.callmebaby.callroom.service.CallRoomRedisService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

@Service
public class SttTranscriptStore {
    private static final int MAX_TRANSCRIPT_SIZE = 200;
    private static final int MAX_CAS_RETRIES = 100;

    private final CallRoomRedisService redisService;
    private final ObjectMapper objectMapper;

    public SttTranscriptStore(
            CallRoomRedisService redisService,
            ObjectMapper objectMapper
    ) {
        this.redisService = redisService;
        this.objectMapper = objectMapper;
    }

    // STT 발화 원자 저장
    public void save(Integer callRoomId, SttTranscriptEvent event) {
        for (int attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
            Optional<String> storedPayload = redisService.findStt(callRoomId);
            List<SttTranscriptEvent> events = storedPayload
                    .map(this::deserialize)
                    .map(SttTranscript::items)
                    .map(ArrayList::new)
                    .orElseGet(ArrayList::new);
            boolean alreadyStored = events.stream().anyMatch(current ->
                    current.eventId().equals(event.eventId())
                            || current.utteranceIndex().equals(event.utteranceIndex())
            );
            if (alreadyStored) {
                return;
            }

            events.add(event);
            events.sort(Comparator.comparing(SttTranscriptEvent::utteranceIndex));
            if (events.size() > MAX_TRANSCRIPT_SIZE) {
                events = new ArrayList<>(events.subList(events.size() - MAX_TRANSCRIPT_SIZE, events.size()));
            }
            if (redisService.compareAndSetStt(callRoomId, storedPayload, serialize(events))) {
                return;
            }
        }
        throw storageFailure();
    }

    public List<SttTranscriptEvent> findTranscript(Integer callRoomId) {
        return redisService.findStt(callRoomId)
                .map(this::deserialize)
                .map(SttTranscript::items)
                .orElseGet(List::of);
    }

    // STT 목록 직렬화
    private String serialize(List<SttTranscriptEvent> events) {
        try {
            return objectMapper.writeValueAsString(new SttTranscript(List.copyOf(events)));
        } catch (BusinessException exception) {
            throw exception;
        } catch (Exception exception) {
            throw storageFailure();
        }
    }

    private SttTranscript deserialize(String payload) {
        try {
            SttTranscript transcript = objectMapper.readValue(payload, SttTranscript.class);
            if (transcript == null || transcript.items() == null) {
                throw storageFailure();
            }
            return new SttTranscript(List.copyOf(transcript.items()));
        } catch (BusinessException exception) {
            throw exception;
        } catch (Exception exception) {
            throw storageFailure();
        }
    }

    private BusinessException storageFailure() {
        return new BusinessException(
                ErrorCode.INTERNAL_SERVER_ERROR,
                "STT transcript storage is invalid"
        );
    }

    private record SttTranscript(List<SttTranscriptEvent> items) {
    }

    public record SttTranscriptEvent(
            String eventId,
            Integer childId,
            Integer utteranceIndex,
            String speaker,
            String text
    ) {
    }
}
