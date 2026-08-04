package com.callmebaby.diary.service;

import com.callmebaby.diary.entity.Diary;

public interface DiaryGenerator {

    DiaryGenerationResult generate(Diary diary);

    default DiaryGenerationResult generate(Diary diary, int generationAttempt) {
        return generate(diary);
    }
}
