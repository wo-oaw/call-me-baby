package com.callmebaby.callroom.service;

import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** STT Agent 생명주기 이벤트 처리 */
@Service
public class SttAgentLifecycleListener {
    private final SttAgentManagerClient client;

    public SttAgentLifecycleListener(SttAgentManagerClient client) {
        this.client = client;
    }

    /** 통화방 활성화 이후 Agent 시작 */
    @Async("sttAgentTaskExecutor")
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void handleCallRoomActivated(CallRoomActivatedEvent event) {
        client.startAgent(event.callRoomId(), event.childId());
    }

    /** 통화방 종료 이후 Agent 정지 */
    @Async("sttAgentTaskExecutor")
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void handleCallRoomEnded(CallRoomEndedEvent event) {
        client.stopAgent(event.callRoomId());
    }
}
