package com.callmebaby.interest.service;

import java.util.concurrent.TimeUnit;
import java.util.Set;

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
        long startedAt = System.nanoTime();
        String requestId = "not-issued";
        PostCallInterestCandidateWriter.StoreResult stored = null;
        try {
            analysisService.prepare(event.callRoomId(), event.childId());
            if (!analysisService.start(event.callRoomId())) {
                return;
            }
            AiTopicClient.PostCallInterestCandidatesResult result =
                    aiTopicClient.summarizeInterestCandidates(
                            event.callRoomId(),
                            new AiTopicClient.PostCallInterestCandidatesRequest(event.childId())
                    );
            requestId = result.requestId();
            stored = writer.store(
                    event.childId(),
                    result.candidates()
            );
            PostCallInterestAnalysisState completed = analysisService.succeed(
                    event.callRoomId(),
                    stored.storedCandidates()
            );
            if (completed.dismissed()) {
                writer.reject(event.childId(), candidateIds(stored));
                analysisService.clear(event.callRoomId());
            }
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
            cleanupStoredCandidates(event.childId(), stored);
            recordFailure(event.callRoomId(), exception.errorCode().code());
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
            cleanupStoredCandidates(event.childId(), stored);
            recordFailure(event.callRoomId(), "UNEXPECTED_ERROR");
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

    /** 저장 후보 ID 조회 */
    private Set<Integer> candidateIds(PostCallInterestCandidateWriter.StoreResult stored) {
        return stored.storedCandidates().stream()
                .map(PostCallInterestCandidateWriter.StoredCandidate::interestId)
                .collect(java.util.stream.Collectors.toSet());
    }

    /** 중간 저장 후보 정리 */
    private void cleanupStoredCandidates(
            Integer childId,
            PostCallInterestCandidateWriter.StoreResult stored
    ) {
        if (stored == null || stored.storedCandidates().isEmpty()) {
            return;
        }
        try {
            writer.reject(childId, candidateIds(stored));
        } catch (RuntimeException cleanupException) {
            log.error(
                    "event=post_call_interest_cleanup_failed childId={} errorType={}",
                    childId,
                    cleanupException.getClass().getSimpleName(),
                    cleanupException
            );
        }
    }

    /** 분석 실패 상태 기록 */
    private void recordFailure(Integer callRoomId, String errorCode) {
        try {
            analysisService.fail(callRoomId, errorCode)
                    .filter(PostCallInterestAnalysisState::dismissed)
                    .ifPresent(state -> analysisService.clear(callRoomId));
        } catch (RuntimeException stateException) {
            log.error(
                    "event=post_call_interest_failure_state_unavailable callRoomId={} errorType={}",
                    callRoomId,
                    stateException.getClass().getSimpleName(),
                    stateException
            );
        }
    }

    /** 경과 시간 계산 */
    private long elapsedMillis(long startedAt) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
    }
}
