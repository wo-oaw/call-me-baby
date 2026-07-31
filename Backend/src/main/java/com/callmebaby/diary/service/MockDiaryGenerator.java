package com.callmebaby.diary.service;

import com.callmebaby.diary.entity.Diary;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(prefix = "app.diary-ai", name = "enabled", havingValue = "false", matchIfMissing = true)
public class MockDiaryGenerator implements DiaryGenerator {

    @Override
    public DiaryGenerationResult generate(Diary diary) {
        // TODO: 통화 요약과 그림 정보를 FastAPI AI 서버에 전달해 실제 제목/본문 생성으로 교체
        return new DiaryGenerationResult(
                "오늘의 그림일기",
                "아이와의 통화 내용을 바탕으로 만든 임시 그림일기입니다."
        );
    }
}
