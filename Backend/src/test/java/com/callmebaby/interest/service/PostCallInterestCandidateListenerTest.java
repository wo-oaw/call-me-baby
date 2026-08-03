package com.callmebaby.interest.service;

import com.callmebaby.callroom.service.CallRoomEndedEvent;
import org.junit.jupiter.api.Test;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/** 통화 후 관심사 분석 이벤트 테스트 */
class PostCallInterestCandidateListenerTest {

    /** 커밋 후 비동기 처리 위임 확인 */
    @Test
    void delegatesAnalysisAfterCommit() {
        PostCallInterestAnalysisProcessor processor = mock(PostCallInterestAnalysisProcessor.class);
        PostCallInterestCandidateListener listener = new PostCallInterestCandidateListener(processor);
        CallRoomEndedEvent event = new CallRoomEndedEvent(
                15,
                7,
                CallRoomEndedEvent.EndSource.PARENT_REQUEST
        );

        listener.onCallRoomEnded(event);

        verify(processor).process(event);
    }
}
