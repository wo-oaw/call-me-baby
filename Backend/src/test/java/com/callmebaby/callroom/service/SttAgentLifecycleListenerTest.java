package com.callmebaby.callroom.service;

import java.lang.reflect.Method;

import org.junit.jupiter.api.Test;
import org.springframework.scheduling.annotation.Async;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/** STT Agent 생명주기 이벤트 테스트 */
class SttAgentLifecycleListenerTest {

    /** 활성화 이벤트 시작 요청 전달 */
    @Test
    void startsAgentForActivatedCallRoom() {
        SttAgentManagerClient client = mock(SttAgentManagerClient.class);
        SttAgentLifecycleListener listener = new SttAgentLifecycleListener(client);

        listener.handleCallRoomActivated(new CallRoomActivatedEvent(
                31,
                7,
                CallRoomActivatedEvent.StartSource.CHILD_JOIN_REQUEST
        ));

        verify(client).startAgent(31, 7);
    }

    /** 종료 이벤트 정지 요청 전달 */
    @Test
    void stopsAgentForEndedCallRoom() {
        SttAgentManagerClient client = mock(SttAgentManagerClient.class);
        SttAgentLifecycleListener listener = new SttAgentLifecycleListener(client);

        listener.handleCallRoomEnded(new CallRoomEndedEvent(
                31,
                7,
                CallRoomEndedEvent.EndSource.PARENT_REQUEST
        ));

        verify(client).stopAgent(31);
    }

    /** 커밋 이후 비동기 처리 설정 확인 */
    @Test
    void handlesLifecycleEventsAsynchronouslyAfterCommit() throws NoSuchMethodException {
        assertLifecycleAnnotations("handleCallRoomActivated", CallRoomActivatedEvent.class);
        assertLifecycleAnnotations("handleCallRoomEnded", CallRoomEndedEvent.class);
    }

    /** 생명주기 메서드 설정 검증 */
    private void assertLifecycleAnnotations(String methodName, Class<?> eventType)
            throws NoSuchMethodException {
        Method method = SttAgentLifecycleListener.class.getMethod(methodName, eventType);
        Async async = method.getAnnotation(Async.class);
        TransactionalEventListener transactional = method.getAnnotation(TransactionalEventListener.class);

        assertNotNull(async);
        assertNotNull(transactional);
        assertEquals("sttAgentTaskExecutor", async.value());
        assertEquals(TransactionPhase.AFTER_COMMIT, transactional.phase());
    }
}
