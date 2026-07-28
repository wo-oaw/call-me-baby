package com.callmebaby.diary.service;

import com.callmebaby.diary.entity.Diary;
import org.springframework.stereotype.Component;

@Component
public class MockDiaryGenerator implements DiaryGenerator {

    @Override
    public DiaryGenerationResult generate(Diary diary) {
        // TODO: FastAPI AI 서버가 준비되면 통화 요약과 그림 정보를 전달해 실제 제목/본문을 생성한다.
        return new DiaryGenerationResult(
                "오늘의 그림일기",
                "아이와의 통화 내용을 바탕으로 만든 임시 그림일기입니다."
        );
    }
}
