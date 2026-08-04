package com.callmebaby.callroom.service;

/** 통화 종료 커밋 뒤 실행할 후처리 식별자 전달 */
public record CallRoomEndedEvent(
        Integer callRoomId,
        Integer childId,
        EndSource source
) {
    public enum EndSource {
        PARENT_REQUEST,
        LIVEKIT_WEBHOOK,
        RECONNECTION_GRACE_EXPIRY
    }
}
