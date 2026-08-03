package com.callmebaby.interest.service;

import com.callmebaby.callroom.service.CallRoomEndedEvent;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/** 통화 후 관심사 분석 이벤트 테스트 */
class PostCallInterestCandidateListenerTest {
    private PostCallInterestAnalysisService analysisService;
    private PostCallInterestAnalysisProcessor processor;
    private PostCallInterestCandidateListener listener;

    /** 테스트 대상 준비 */
    @BeforeEach
    void setUp() {
        analysisService = mock(PostCallInterestAnalysisService.class);
        processor = mock(PostCallInterestAnalysisProcessor.class);
        listener = new PostCallInterestCandidateListener(analysisService, processor);
    }

    /** 커밋 전 분석 작업 생성 확인 */
    @Test
    void preparesAnalysisBeforeCommit() {
        listener.prepare(event());

        verify(analysisService).prepare(15);
    }

    /** 커밋 후 비동기 처리 위임 확인 */
    @Test
    void delegatesAnalysisAfterCommit() {
        listener.onCallRoomEnded(event());

        verify(processor).process(event());
    }

    /** 통화 종료 이벤트 생성 */
    private CallRoomEndedEvent event() {
        return new CallRoomEndedEvent(15, 7, CallRoomEndedEvent.EndSource.PARENT_REQUEST);
    }
}
