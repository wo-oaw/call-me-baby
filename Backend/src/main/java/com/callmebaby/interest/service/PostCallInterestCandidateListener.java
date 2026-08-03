package com.callmebaby.interest.service;

import com.callmebaby.callroom.service.CallRoomEndedEvent;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** 통화 종료 관심사 분석 이벤트 처리 */
@Component
public class PostCallInterestCandidateListener {
    private final PostCallInterestAnalysisService analysisService;
    private final PostCallInterestAnalysisProcessor processor;

    /** 분석 이벤트 처리 구성 */
    public PostCallInterestCandidateListener(
            PostCallInterestAnalysisService analysisService,
            PostCallInterestAnalysisProcessor processor
    ) {
        this.analysisService = analysisService;
        this.processor = processor;
    }

    /** 분석 작업 사전 생성 */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void prepare(CallRoomEndedEvent event) {
        analysisService.prepare(event.callRoomId());
    }

    /** 분석 작업 비동기 실행 */
    @Async("interestAnalysisTaskExecutor")
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onCallRoomEnded(CallRoomEndedEvent event) {
        processor.process(event);
    }
}
