package com.callmebaby.callroom.service;

public record CallRoomActivatedEvent(
        Integer callRoomId,
        Integer childId,
        StartSource source
) {
    public enum StartSource {
        CHILD_JOIN_REQUEST,
        LIVEKIT_WEBHOOK
    }
}
