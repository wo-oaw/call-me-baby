package com.callmebaby.conversation;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 대화 제안 신호 처리 테스트 */
class ConversationSignalProcessorTest {
    private AiTopicClient aiTopicClient;
    private ConversationSuggestionService suggestionService;
    private ConversationSignalProcessor processor;

    /** 테스트 처리기 준비 */
    @BeforeEach
    void setUp() {
        aiTopicClient = mock(AiTopicClient.class);
        suggestionService = mock(ConversationSuggestionService.class);
        processor = new ConversationSignalProcessor(aiTopicClient, suggestionService);
    }

    /** 노출 신호 단독 처리 확인 */
    @Test
    void recordsExposureWithoutDecision() {
        ConversationSignalEvent event = exposure();

        processor.process(event);

        verify(aiTopicClient).markPromptExposed(eq(15), any());
        verify(aiTopicClient, never()).recordDecision(any(), any());
        verify(aiTopicClient, never()).generateQuestions(any(), any());
    }

    /** 이어가기 질문 생성 확인 */
    @Test
    void recordsContinueAndGeneratesQuestions() {
        ConversationSignalEvent event = decision(AiTopicClient.RealtimeDecision.CONTINUE);
        AiTopicClient.QuestionGenerationResult result = questionResult();
        when(aiTopicClient.generateQuestions(eq(15), any())).thenReturn(result);

        processor.process(event);

        verify(aiTopicClient).markPromptExposed(eq(15), any());
        verify(aiTopicClient).recordDecision(
                eq(15),
                org.mockito.ArgumentMatchers.argThat(request ->
                        request.decision() == AiTopicClient.RealtimeDecision.CONTINUE
                                && request.decisionId().equals("dec_abc"))
        );
        verify(aiTopicClient).generateQuestions(
                eq(15),
                org.mockito.ArgumentMatchers.argThat(request ->
                        request.questionSetId().equals("qset_abc")
                                && request.count() == 3)
        );
        verify(suggestionService).saveGeneratedQuestions(event, result);
    }

    /** 다른 주제 질문 미생성 확인 */
    @Test
    void recordsSkipWithoutQuestions() {
        processor.process(decision(AiTopicClient.RealtimeDecision.SKIP));

        verify(aiTopicClient).recordDecision(eq(15), any());
        verify(aiTopicClient, never()).generateQuestions(any(), any());
        verify(suggestionService, never()).saveGeneratedQuestions(any(), any());
    }

    /** 테스트 노출 신호 생성 */
    private ConversationSignalEvent exposure() {
        return ConversationSignalEvent.exposure(
                15,
                7,
                "sug_abc",
                "DINOSAURS",
                "stt-001",
                Instant.parse("2026-08-04T00:00:00Z")
        );
    }

    /** 테스트 선택 신호 생성 */
    private ConversationSignalEvent decision(AiTopicClient.RealtimeDecision decision) {
        return ConversationSignalEvent.decision(
                15,
                7,
                "sug_abc",
                "DINOSAURS",
                "stt-001",
                decision,
                Instant.parse("2026-08-04T00:00:00Z")
        );
    }

    /** 테스트 질문 결과 생성 */
    private AiTopicClient.QuestionGenerationResult questionResult() {
        return new AiTopicClient.QuestionGenerationResult(
                false,
                "qset_abc",
                "sug_abc",
                "DINOSAURS",
                3,
                Instant.parse("2026-08-04T00:00:01Z"),
                "TEMPLATE_ONLY",
                "TEMPLATE",
                "1.0.0",
                List.of(
                        new AiTopicClient.GeneratedQuestion("q1", "t1", "P1", "질문1"),
                        new AiTopicClient.GeneratedQuestion("q2", "t2", "P2", "질문2"),
                        new AiTopicClient.GeneratedQuestion("q3", "t3", "P3", "질문3")
                ),
                new AiTopicClient.QuestionSafetyResult(true, List.of("LENGTH"))
        );
    }
}
