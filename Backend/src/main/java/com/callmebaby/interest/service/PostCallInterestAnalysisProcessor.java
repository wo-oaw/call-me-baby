package com.callmebaby.interest.service;

import java.util.concurrent.TimeUnit;

import com.callmebaby.callroom.service.CallRoomEndedEvent;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.conversation.AiTopicClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/** 통화 후 관심사 분석 실행 */
@Service
public class PostCallInterestAnalysisProcessor {
    private static final Logger log = LoggerFactory.getLogger(PostCallInterestAnalysisProcessor.class);

    private final AiTopicClient aiTopicClient;
    private final PostCallInterestCandidateWriter writer;
    private final PostCallInterestAnalysisService analysisService;

    /** 분석 실행 구성 */
    public PostCallInterestAnalysisProcessor(
            AiTopicClient aiTopicClient,
            PostCallInterestCandidateWriter writer,
            PostCallInterestAnalysisService analysisService
    ) {
        this.aiTopicClient = aiTopicClient;
        this.writer = writer;
        this.analysisService = analysisService;
    }

    /** 관심사 분석 처리 */
    public void process(CallRoomEndedEvent event) {
        if (!analysisService.start(event.callRoomId())) {
            return;
        }

        long startedAt = System.nanoTime();
        String requestId = "not-issued";
        try {
            AiTopicClient.PostCallInterestCandidatesResult result =
                    aiTopicClient.summarizeInterestCandidates(
                            event.callRoomId(),
                            new AiTopicClient.PostCallInterestCandidatesRequest(event.childId())
                    );
            requestId = result.requestId();
            PostCallInterestCandidateWriter.StoreResult stored = writer.store(
                    event.callRoomId(),
                    event.childId(),
                    result.candidates()
            );
            log.info(
                    "event=post_call_interest_analysis_succeeded requestId={} callRoomId={} childId={} "
                            + "endSource={} durationMs={} candidateCount={} storedCount={} "
                            + "existingCount={} missingCatalogCount={}",
                    requestId,
                    event.callRoomId(),
                    event.childId(),
                    event.source(),
                    elapsedMillis(startedAt),
                    result.candidateCount(),
                    stored.storedCount(),
                    stored.existingCount(),
                    stored.missingCatalogCount()
            );
        } catch (BusinessException exception) {
            analysisService.fail(event.callRoomId(), exception.errorCode().code());
            log.warn(
                    "event=post_call_interest_analysis_failed requestId={} callRoomId={} childId={} "
                            + "durationMs={} errorCode={} errorType={}",
                    requestId,
                    event.callRoomId(),
                    event.childId(),
                    elapsedMillis(startedAt),
                    exception.errorCode().code(),
                    exception.getClass().getSimpleName()
            );
        } catch (RuntimeException exception) {
            analysisService.fail(event.callRoomId(), "UNEXPECTED_ERROR");
            log.error(
                    "event=post_call_interest_analysis_failed requestId={} callRoomId={} childId={} "
                            + "durationMs={} errorCode=UNEXPECTED_ERROR errorType={}",
                    requestId,
                    event.callRoomId(),
                    event.childId(),
                    elapsedMillis(startedAt),
                    exception.getClass().getSimpleName(),
                    exception
            );
        }
    }

    /** 경과 시간 계산 */
    private long elapsedMillis(long startedAt) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
    }
}
