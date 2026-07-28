package com.callmebaby.callroom.service;

import com.callmebaby.callroom.entity.ParticipantRole;
import org.springframework.stereotype.Component;

@Component
public class CallRoomNamingPolicy {
    private static final String LIVEKIT_ROOM_PREFIX = "call-room-";

    public String liveKitRoomName(Integer callRoomId) {
        return LIVEKIT_ROOM_PREFIX + requirePositive("callRoomId", callRoomId);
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
