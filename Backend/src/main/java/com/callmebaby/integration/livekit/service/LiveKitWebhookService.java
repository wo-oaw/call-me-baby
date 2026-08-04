package com.callmebaby.integration.livekit.service;

import java.util.Optional;

import com.callmebaby.callroom.service.CallRoomNamingPolicy;
import com.callmebaby.callroom.service.CallRoomService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.integration.livekit.config.LiveKitProperties;
import io.livekit.server.WebhookReceiver;
import livekit.LivekitWebhook;
import org.springframework.stereotype.Service;

@Service
public class LiveKitWebhookService {
    private static final String PARTICIPANT_JOINED = "participant_joined";
    private static final String PARTICIPANT_LEFT = "participant_left";
    private static final String ROOM_FINISHED = "room_finished";

    private final LiveKitProperties properties;
    private final CallRoomNamingPolicy namingPolicy;
    private final CallRoomService callRoomService;

    public LiveKitWebhookService(
            LiveKitProperties properties,
            CallRoomNamingPolicy namingPolicy,
            CallRoomService callRoomService
    ) {
        this.properties = properties;
        this.namingPolicy = namingPolicy;
        this.callRoomService = callRoomService;
    }

    public void receive(String body, String authorization) {
        LivekitWebhook.WebhookEvent event = parseEvent(body, authorization);
        if (isSupportedEvent(event.getEvent()) && (!event.hasRoom() || event.getRoom().getName().isBlank())) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }
        if (!event.hasRoom()) {
            return;
        }

        Optional<Integer> callRoomId = namingPolicy.parseCallRoomId(event.getRoom().getName());
        if (callRoomId.isEmpty()) {
            return;
        }

        switch (event.getEvent()) {
            case PARTICIPANT_JOINED -> callRoomService.synchronizeParticipantJoined(
                    callRoomId.get(),
                    participantIdentity(event)
            );
            case PARTICIPANT_LEFT -> callRoomService.synchronizeParticipantLeft(
                    callRoomId.get(),
                    participantIdentity(event),
                    event.getRoom().getNumParticipants()
            );
            case ROOM_FINISHED -> callRoomService.synchronizeRoomFinished(callRoomId.get());
            default -> {
                // Other LiveKit events are intentionally ignored until their domain contract is defined.
            }
        }
    }

    private LivekitWebhook.WebhookEvent parseEvent(String body, String authorization) {
        if (body == null || body.isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }
        if (properties.apiKey().isBlank() || properties.apiSecret().isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_LIVEKIT_WEBHOOK);
        }

        try {
            WebhookReceiver receiver = new WebhookReceiver(properties.apiKey(), properties.apiSecret());
            if (properties.verificationEnabled()) {
                return receiver.receive(body, authorization);
            }
            return receiver.receive(body, authorization, true);
        } catch (RuntimeException exception) {
            throw new BusinessException(ErrorCode.INVALID_LIVEKIT_WEBHOOK);
        }
    }

    private String participantIdentity(LivekitWebhook.WebhookEvent event) {
        if (!event.hasParticipant() || event.getParticipant().getIdentity().isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }
        return event.getParticipant().getIdentity();
    }

    private boolean isSupportedEvent(String eventName) {
        return PARTICIPANT_JOINED.equals(eventName)
                || PARTICIPANT_LEFT.equals(eventName)
                || ROOM_FINISHED.equals(eventName);
    }
}
