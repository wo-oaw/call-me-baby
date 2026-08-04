package com.callmebaby.diary.service;

import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.entity.DiaryStatus;
import com.callmebaby.diary.repository.DiaryRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
public class DiaryGenerationProcessor {
    private final DiaryRepository diaryRepository;
    private final DiaryGenerator diaryGenerator;

    public DiaryGenerationProcessor(
            DiaryRepository diaryRepository,
            DiaryGenerator diaryGenerator
    ) {
        this.diaryRepository = diaryRepository;
        this.diaryGenerator = diaryGenerator;
    }

    @Transactional
    public void process(Integer diaryId) {
        process(diaryId, 0);
    }

    @Transactional
    public void process(Integer diaryId, int generationAttempt) {
        Diary diary = diaryRepository.findById(diaryId).orElse(null);
        if (diary == null || diary.getDiaryStatus() != DiaryStatus.PENDING) {
            return;
        }

        try {
            diary.startProcessing();
            diaryRepository.saveAndFlush(diary);

            DiaryGenerationResult result = generationAttempt == 0
                    ? diaryGenerator.generate(diary)
                    : diaryGenerator.generate(diary, generationAttempt);
            diary.complete(result.body());
        } catch (RuntimeException exception) {
            diary.fail();
            log.warn("그림일기 생성에 실패했습니다. diaryId={}", diaryId, exception);
        }
    }
}
