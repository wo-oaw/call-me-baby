package com.callmebaby.conversation;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.springframework.stereotype.Service;

/** 비동기 대화 제안 신호 처리 */
@Service
public class ConversationSignalProcessor {
    private static final int QUESTION_COUNT = 3;
    private static final String QUESTION_SET_ID_PREFIX = "qset_";
    private static final String SUGGESTION_ID_PREFIX = "sug_";

    private final AiTopicClient aiTopicClient;
    private final ConversationSuggestionService suggestionService;

    /** 신호 처리 구성 */
    public ConversationSignalProcessor(
            AiTopicClient aiTopicClient,
            ConversationSuggestionService suggestionService
    ) {
        this.aiTopicClient = aiTopicClient;
        this.suggestionService = suggestionService;
    }

    /** 신호 종류별 처리 */
    public void process(ConversationSignalEvent event) {
        markExposed(event);
        if (event.type() == ConversationSignalEvent.SignalType.EXPOSURE) {
            return;
        }

        aiTopicClient.recordDecision(event.callRoomId(), new AiTopicClient.ParentDecisionRequest(
                event.childId(),
                event.suggestionId(),
                decisionId(event.suggestionId()),
                event.decision()
        ));
        if (event.decision() != AiTopicClient.RealtimeDecision.CONTINUE) {
            return;
        }

        AiTopicClient.QuestionGenerationResult result = aiTopicClient.generateQuestions(
                event.callRoomId(),
                new AiTopicClient.QuestionGenerationRequest(
                        event.childId(),
                        event.suggestionId(),
                        questionSetId(event.suggestionId()),
                        QUESTION_COUNT
                )
        );
        if (!event.topicKey().equals(result.topicKey())) {
            throw new BusinessException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        }
        suggestionService.saveGeneratedQuestions(event, result);
    }

    /** AI 노출 상태 선반영 */
    private void markExposed(ConversationSignalEvent event) {
        aiTopicClient.markPromptExposed(
                event.callRoomId(),
                new AiTopicClient.PromptExposedRequest(
                        event.childId(),
                        event.suggestionId(),
                        event.topicKey(),
                        event.sourceEventId()
                )
        );
    }

    /** 결정 멱등 ID 생성 */
    private String decisionId(String suggestionId) {
        return "dec_" + suffix(suggestionId);
    }

    /** 질문 묶음 멱등 ID 생성 */
    private String questionSetId(String suggestionId) {
        return QUESTION_SET_ID_PREFIX + suffix(suggestionId);
    }

    /** 추천 ID 접두어 제거 */
    private String suffix(String suggestionId) {
        if (suggestionId == null || !suggestionId.startsWith(SUGGESTION_ID_PREFIX)) {
            throw new IllegalArgumentException("suggestionId is invalid");
        }
        return suggestionId.substring(SUGGESTION_ID_PREFIX.length());
    }
}
