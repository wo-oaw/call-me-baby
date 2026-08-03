package com.callmebaby.interest.service;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.callmebaby.callroom.service.CallRoomEndedEvent;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.conversation.AiTopicClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 통화 후 관심사 분석 실행 테스트 */
class PostCallInterestAnalysisProcessorTest {
    private AiTopicClient aiTopicClient;
    private PostCallInterestCandidateWriter writer;
    private PostCallInterestAnalysisService analysisService;
    private PostCallInterestAnalysisProcessor processor;

    /** 테스트 대상 준비 */
    @BeforeEach
    void setUp() {
        aiTopicClient = mock(AiTopicClient.class);
        writer = mock(PostCallInterestCandidateWriter.class);
        analysisService = mock(PostCallInterestAnalysisService.class);
        processor = new PostCallInterestAnalysisProcessor(aiTopicClient, writer, analysisService);
    }

    /** 분석 성공 상태 저장 확인 */
    @Test
    void storesSuccessfulAnalysis() {
        PostCallInterestCandidateWriter.StoredCandidate candidate =
                new PostCallInterestCandidateWriter.StoredCandidate(
                        11,
                        "공룡",
                        "생명과학",
                        new BigDecimal("0.9")
                );
        PostCallInterestCandidateWriter.StoreResult stored =
                new PostCallInterestCandidateWriter.StoreResult(1, 0, 0, List.of(candidate));
        when(analysisService.start(15)).thenReturn(true);
        when(aiTopicClient.summarizeInterestCandidates(
                15,
                new AiTopicClient.PostCallInterestCandidatesRequest(7)
        )).thenReturn(result());
        when(writer.store(7, List.of())).thenReturn(stored);
        when(analysisService.succeed(15, List.of(candidate)))
                .thenReturn(PostCallInterestAnalysisState.pending(
                        15,
                        7,
                        java.time.Instant.parse("2026-08-03T00:00:00Z")
                ));

        processor.process(event());

        verify(analysisService).prepare(15, 7);
        verify(writer).store(7, List.of());
        verify(analysisService).succeed(15, List.of(candidate));
        verify(analysisService, never()).fail(any(), any());
    }

    /** AI 실패 상태 기록 확인 */
    @Test
    void recordsAiFailure() {
        when(analysisService.start(15)).thenReturn(true);
        when(aiTopicClient.summarizeInterestCandidates(any(), any()))
                .thenThrow(new BusinessException(ErrorCode.AI_SERVICE_UNAVAILABLE));
        when(analysisService.fail(15, "AI_SERVICE_UNAVAILABLE")).thenReturn(Optional.empty());

        processor.process(event());

        verify(analysisService).prepare(15, 7);
        verify(analysisService).fail(15, "AI_SERVICE_UNAVAILABLE");
        verify(writer, never()).store(any(), any());
    }

    /** 중복 실행 차단 확인 */
    @Test
    void ignoresAlreadyStartedAnalysis() {
        when(analysisService.start(15)).thenReturn(false);

        processor.process(event());

        verify(analysisService).prepare(15, 7);
        verify(aiTopicClient, never()).summarizeInterestCandidates(any(), any());
    }

    /** 통화 종료 이벤트 생성 */
    private CallRoomEndedEvent event() {
        return new CallRoomEndedEvent(15, 7, CallRoomEndedEvent.EndSource.PARENT_REQUEST);
    }

    /** 빈 분석 결과 생성 */
    private AiTopicClient.PostCallInterestCandidatesResult result() {
        return new AiTopicClient.PostCallInterestCandidatesResult(
                "be-request-1",
                "post-call-interest-v1",
                "post-call-interest-score-v1",
                0,
                0,
                0,
                Map.of(),
                List.of()
        );
    }
}
