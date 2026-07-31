package com.callmebaby.interest.service;

import java.util.concurrent.TimeUnit;

import com.callmebaby.callroom.service.CallRoomEndedEvent;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.conversation.AiTopicClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** 통화 종료 커밋 뒤 AI 후보를 조회하고 저장 실패를 통화 처리와 격리 */
@Component
public class PostCallInterestCandidateListener {
    private static final Logger log = LoggerFactory.getLogger(PostCallInterestCandidateListener.class);

    private final AiTopicClient aiTopicClient;
    private final PostCallInterestCandidateWriter writer;

    public PostCallInterestCandidateListener(
            AiTopicClient aiTopicClient,
            PostCallInterestCandidateWriter writer
    ) {
        this.aiTopicClient = aiTopicClient;
        this.writer = writer;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onCallRoomEnded(CallRoomEndedEvent event) {
        long startedAt = System.nanoTime();
        String requestId = "not-issued";
        try {
            AiTopicClient.PostCallInterestCandidatesResult candidates =
                    aiTopicClient.summarizeInterestCandidates(
                            event.callRoomId(),
                            new AiTopicClient.PostCallInterestCandidatesRequest(event.childId())
                    );
            requestId = candidates.requestId();
            PostCallInterestCandidateWriter.StoreResult stored = writer.store(
                    event.childId(),
                    candidates.candidates()
            );
            log.info(
                    "event=post_call_interest_candidates_stored requestId={} callRoomId={} childId={} "
                            + "endSource={} durationMs={} evaluatedTopicCount={} candidateCount={} "
                            + "storedCount={} existingCount={} missingCatalogCount={} policyVersion={} scoreVersion={}",
                    candidates.requestId(),
                    event.callRoomId(),
                    event.childId(),
                    event.source(),
                    elapsedMillis(startedAt),
                    candidates.evaluatedTopicCount(),
                    candidates.candidateCount(),
                    stored.storedCount(),
                    stored.existingCount(),
                    stored.missingCatalogCount(),
                    candidates.policyVersion(),
                    candidates.scoreVersion()
            );
        } catch (BusinessException exception) {
            log.warn(
                    "event=post_call_interest_candidates_failed requestId={} callRoomId={} childId={} "
                            + "endSource={} durationMs={} errorCode={} errorType={}",
                    requestId,
                    event.callRoomId(),
                    event.childId(),
                    event.source(),
                    elapsedMillis(startedAt),
                    exception.errorCode().code(),
                    exception.getClass().getSimpleName()
            );
        } catch (RuntimeException exception) {
            log.error(
                    "event=post_call_interest_candidates_failed requestId={} callRoomId={} childId={} "
                            + "endSource={} durationMs={} errorCode=UNEXPECTED_ERROR errorType={}",
                    requestId,
                    event.callRoomId(),
                    event.childId(),
                    event.source(),
                    elapsedMillis(startedAt),
                    exception.getClass().getSimpleName(),
                    exception
            );
        }
    }

    private long elapsedMillis(long startedAt) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
    }

}
