package com.callmebaby.callroom.service;

import java.util.Optional;

import com.callmebaby.callroom.entity.ParticipantRole;
import org.springframework.stereotype.Component;

@Component
public class CallRoomNamingPolicy {
    private static final String LIVEKIT_ROOM_PREFIX = "call-room-";

    public String liveKitRoomName(Integer callRoomId) {
        return LIVEKIT_ROOM_PREFIX + requirePositive("callRoomId", callRoomId);
    }

    public Optional<Integer> parseCallRoomId(String roomName) {
        if (roomName == null || !roomName.startsWith(LIVEKIT_ROOM_PREFIX)) {
            return Optional.empty();
        }

        String idPart = roomName.substring(LIVEKIT_ROOM_PREFIX.length());
        try {
            int callRoomId = Integer.parseInt(idPart);
            return callRoomId > 0 ? Optional.of(callRoomId) : Optional.empty();
        } catch (NumberFormatException exception) {
            return Optional.empty();
        }
    }

    public String parentIdentity(Integer parentId, Integer callRoomId) {
        return participantIdentity(ParticipantRole.PARENT, parentId, callRoomId);
    }

    public String childIdentity(Integer childId, Integer callRoomId) {
        return participantIdentity(ParticipantRole.CHILD, childId, callRoomId);
    }

    public String participantIdentity(ParticipantRole role, Integer participantId, Integer callRoomId) {
        if (role == null) {
            throw new IllegalArgumentException("participant role must not be null");
        }

        Integer checkedParticipantId = requirePositive("participantId", participantId);
        Integer checkedCallRoomId = requirePositive("callRoomId", callRoomId);

        return switch (role) {
            case PARENT -> "parent-" + checkedParticipantId + "-room-" + checkedCallRoomId;
            case CHILD -> "child-" + checkedParticipantId + "-room-" + checkedCallRoomId;
            case AI_AGENT -> "ai-agent-" + checkedParticipantId + "-room-" + checkedCallRoomId;
        };
    }

    private Integer requirePositive(String fieldName, Integer value) {
        if (value == null || value <= 0) {
            throw new IllegalArgumentException(fieldName + " must be positive");
        }
        return value;
    }
}
