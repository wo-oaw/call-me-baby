package com.callmebaby.diary.service;

import com.callmebaby.diary.entity.DiaryFailureCode;

public class DiaryGenerationException extends RuntimeException {
    private final DiaryFailureCode failureCode;

    public DiaryGenerationException(DiaryFailureCode failureCode) {
        super(failureCode.name());
        this.failureCode = failureCode;
    }

    public DiaryFailureCode failureCode() {
        return failureCode;
    }
}
