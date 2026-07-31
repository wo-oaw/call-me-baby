package com.callmebaby.conversation;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import com.callmebaby.callroom.service.CallRoomRedisService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

@Service
public class SttTranscriptStore {
    private static final int MAX_TRANSCRIPT_SIZE = 200;

    private final CallRoomRedisService redisService;
    private final ObjectMapper objectMapper;

    public SttTranscriptStore(
            CallRoomRedisService redisService,
            ObjectMapper objectMapper
    ) {
        this.redisService = redisService;
        this.objectMapper = objectMapper;
    }

    public synchronized void save(Integer callRoomId, SttTranscriptEvent event) {
        List<SttTranscriptEvent> events = new ArrayList<>(findTranscript(callRoomId));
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
            events = events.subList(events.size() - MAX_TRANSCRIPT_SIZE, events.size());
        }
        save(callRoomId, events);
    }

    public List<SttTranscriptEvent> findTranscript(Integer callRoomId) {
        return redisService.findStt(callRoomId)
                .map(this::deserialize)
                .map(SttTranscript::items)
                .orElseGet(List::of);
    }

    private void save(Integer callRoomId, List<SttTranscriptEvent> events) {
        try {
            redisService.saveStt(
                    callRoomId,
                    objectMapper.writeValueAsString(new SttTranscript(List.copyOf(events)))
            );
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
