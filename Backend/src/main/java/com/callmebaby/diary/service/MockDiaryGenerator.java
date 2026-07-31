package com.callmebaby.diary.service;

import com.callmebaby.diary.entity.Diary;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(prefix = "app.diary-ai", name = "enabled", havingValue = "false", matchIfMissing = true)
public class MockDiaryGenerator implements DiaryGenerator {

    @Override
    public DiaryGenerationResult generate(Diary diary) {
        // 개발 환경 임시 본문 생성
        return new DiaryGenerationResult("아이와의 통화 내용을 바탕으로 만든 임시 그림일기입니다.");
    }
}
