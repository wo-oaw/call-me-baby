package com.callmebaby.conversation;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import com.callmebaby.callroom.service.CallRoomRedisService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/** 통화 확정 발화 임시 저장 */
@Service
public class CallTranscriptStore {
    private static final int MAX_UTTERANCES = 200;

    private final CallRoomRedisService redisService;
    private final ObjectMapper objectMapper;

    public CallTranscriptStore(
            CallRoomRedisService redisService,
            ObjectMapper objectMapper
    ) {
        this.redisService = redisService;
        this.objectMapper = objectMapper;
    }

    /** 확정 발화 저장 */
    public synchronized SaveResult save(Integer callRoomId, Utterance utterance) {
        List<Utterance> utterances = new ArrayList<>(findAll(callRoomId));
        for (Utterance saved : utterances) {
            if (saved.eventId().equals(utterance.eventId())
                    || saved.utteranceIndex().equals(utterance.utteranceIndex())) {
                if (saved.equals(utterance)) {
                    return new SaveResult(true, utterances.size());
                }
                throw new BusinessException(
                        ErrorCode.DUPLICATE_RESOURCE,
                        "STT eventId or utteranceIndex already exists"
                );
            }
        }
        if (utterances.size() >= MAX_UTTERANCES) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST, "STT utterance limit exceeded");
        }

        utterances.add(utterance);
        utterances.sort(Comparator.comparing(Utterance::utteranceIndex));
        saveAll(callRoomId, utterances);
        return new SaveResult(false, utterances.size());
    }

    /** 확정 발화 조회 */
    public List<Utterance> findAll(Integer callRoomId) {
        return redisService.findStt(callRoomId)
                .map(this::deserialize)
                .map(TranscriptStore::utterances)
                .orElseGet(List::of);
    }

    private void saveAll(Integer callRoomId, List<Utterance> utterances) {
        // 확정 발화 직렬화
        try {
            redisService.saveStt(
                    callRoomId,
                    objectMapper.writeValueAsString(new TranscriptStore(List.copyOf(utterances)))
            );
        } catch (BusinessException exception) {
            throw exception;
        } catch (Exception exception) {
            throw storageFailure();
        }
    }

    private TranscriptStore deserialize(String payload) {
        // 확정 발화 역직렬화
        try {
            TranscriptStore store = objectMapper.readValue(payload, TranscriptStore.class);
            if (store == null || store.utterances() == null) {
                throw storageFailure();
            }
            List<Utterance> utterances = store.utterances().stream()
                    .sorted(Comparator.comparing(Utterance::utteranceIndex))
                    .toList();
            return new TranscriptStore(utterances);
        } catch (BusinessException exception) {
            throw exception;
        } catch (Exception exception) {
            throw storageFailure();
        }
    }

    private BusinessException storageFailure() {
        // 저장소 오류 변환
        return new BusinessException(
                ErrorCode.INTERNAL_SERVER_ERROR,
                "Call transcript storage is invalid"
        );
    }

    public record Utterance(
            String eventId,
            Integer utteranceIndex,
            Speaker speaker,
            String text
    ) {
    }

    public record SaveResult(boolean duplicate, int utteranceCount) {
    }

    public enum Speaker {
        CHILD,
        PARENT
    }

    private record TranscriptStore(List<Utterance> utterances) {
    }
}
