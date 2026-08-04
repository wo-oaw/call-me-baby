package com.callmebaby.diary.service;

public record DiaryGenerationRequestedEvent(Integer diaryId, int generationAttempt) {

    public DiaryGenerationRequestedEvent(Integer diaryId) {
        this(diaryId, 0);
    }
}
