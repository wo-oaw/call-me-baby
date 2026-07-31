package com.callmebaby.interest.service;

import java.util.List;
import java.util.Map;

import com.callmebaby.callroom.service.CallRoomEndedEvent;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.conversation.AiTopicClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class PostCallInterestCandidateListenerTest {
    private AiTopicClient aiTopicClient;
    private PostCallInterestCandidateWriter writer;
    private PostCallInterestCandidateListener listener;

    @BeforeEach
    void setUp() {
        aiTopicClient = mock(AiTopicClient.class);
        writer = mock(PostCallInterestCandidateWriter.class);
        listener = new PostCallInterestCandidateListener(aiTopicClient, writer);
    }

    @Test
    void storesCandidatesAfterAnalysis() {
        AiTopicClient.PostCallInterestCandidatesResult result =
                new AiTopicClient.PostCallInterestCandidatesResult(
                        "be-request-1",
                        "post-call-interest-v1",
                        "post-call-interest-score-v1",
                        0,
                        0,
                        0,
                        Map.of(),
                        List.of()
                );
        when(aiTopicClient.summarizeInterestCandidates(
                15,
                new AiTopicClient.PostCallInterestCandidatesRequest(7)
        )).thenReturn(result);
        when(writer.store(7, List.of()))
                .thenReturn(new PostCallInterestCandidateWriter.StoreResult(0, 0, 0));

        listener.onCallRoomEnded(event());

        verify(writer).store(7, List.of());
    }

    @Test
    void isolatesAiFailureFromCallEndFlow() {
        when(aiTopicClient.summarizeInterestCandidates(any(), any()))
                .thenThrow(new BusinessException(ErrorCode.AI_SERVICE_UNAVAILABLE));

        assertThatCode(() -> listener.onCallRoomEnded(event())).doesNotThrowAnyException();

        verifyNoInteractions(writer);
    }

    private CallRoomEndedEvent event() {
        return new CallRoomEndedEvent(15, 7, CallRoomEndedEvent.EndSource.PARENT_REQUEST);
    }
}
