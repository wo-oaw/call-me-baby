package com.callmebaby.callroom.service;

import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

@Service
public class SttAgentLifecycleListener {
    private final SttAgentManagerClient client;

    public SttAgentLifecycleListener(SttAgentManagerClient client) {
        this.client = client;
    }

    @EventListener
    public void handleCallRoomActivated(CallRoomActivatedEvent event) {
        client.startAgent(event.callRoomId(), event.childId());
    }

    @EventListener
    public void handleCallRoomEnded(CallRoomEndedEvent event) {
        client.stopAgent(event.callRoomId());
    }
}
