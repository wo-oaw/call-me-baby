package com.callmebaby.diary.service;

import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class DiaryGenerationEventListener {
    private final DiaryGenerationProcessor diaryGenerationProcessor;

    public DiaryGenerationEventListener(DiaryGenerationProcessor diaryGenerationProcessor) {
        this.diaryGenerationProcessor = diaryGenerationProcessor;
    }

    @Async("diaryTaskExecutor")
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void handle(DiaryGenerationRequestedEvent event) {
        diaryGenerationProcessor.process(event.diaryId(), event.generationAttempt());
    }
}
