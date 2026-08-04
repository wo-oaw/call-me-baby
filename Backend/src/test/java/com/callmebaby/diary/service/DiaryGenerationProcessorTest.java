package com.callmebaby.diary.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.Optional;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.entity.DiaryFailureCode;
import com.callmebaby.diary.entity.DiaryStatus;
import com.callmebaby.diary.repository.DiaryRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class DiaryGenerationProcessorTest {
    @Mock
    private DiaryRepository diaryRepository;

    @Mock
    private DiaryGenerator diaryGenerator;

    @Test
    void processCompletesPendingDiary() {
        Diary diary = pendingDiary();
        when(diaryRepository.findById(1)).thenReturn(Optional.of(diary));
        when(diaryGenerator.generate(diary)).thenReturn(new DiaryGenerationResult("generated body"));
        DiaryGenerationProcessor processor = new DiaryGenerationProcessor(diaryRepository, diaryGenerator);

        processor.process(1);

        assertEquals(DiaryStatus.COMPLETED, diary.getDiaryStatus());
        assertEquals("generated body", diary.getBody());
        verify(diaryRepository).saveAndFlush(diary);
    }

    @Test
    void processMarksDiaryFailedWhenGeneratorThrows() {
        Diary diary = pendingDiary();
        when(diaryRepository.findById(1)).thenReturn(Optional.of(diary));
        when(diaryGenerator.generate(diary)).thenThrow(new IllegalStateException("AI unavailable"));
        DiaryGenerationProcessor processor = new DiaryGenerationProcessor(diaryRepository, diaryGenerator);

        processor.process(1);

        assertEquals(DiaryStatus.FAILED, diary.getDiaryStatus());
        assertNull(diary.getFailureCode());
    }

    @Test
    void processStoresKnownGenerationFailureCode() {
        Diary diary = pendingDiary();
        when(diaryRepository.findById(1)).thenReturn(Optional.of(diary));
        when(diaryGenerator.generate(diary)).thenThrow(new DiaryGenerationException(
                DiaryFailureCode.INSUFFICIENT_CHILD_SPEECH
        ));
        DiaryGenerationProcessor processor = new DiaryGenerationProcessor(diaryRepository, diaryGenerator);

        processor.process(1);

        assertEquals(DiaryStatus.FAILED, diary.getDiaryStatus());
        assertEquals(DiaryFailureCode.INSUFFICIENT_CHILD_SPEECH, diary.getFailureCode());
    }

    @Test
    void processMarksDiaryFailedWhenGeneratedBodyExceedsLimit() {
        Diary diary = pendingDiary();
        when(diaryRepository.findById(1)).thenReturn(Optional.of(diary));
        when(diaryGenerator.generate(diary)).thenReturn(new DiaryGenerationResult("가".repeat(
                Diary.BODY_MAX_LENGTH + 1
        )));
        DiaryGenerationProcessor processor = new DiaryGenerationProcessor(diaryRepository, diaryGenerator);

        processor.process(1);

        assertEquals(DiaryStatus.FAILED, diary.getDiaryStatus());
        assertNull(diary.getBody());
    }

    @Test
    void processDoesNotGenerateNonPendingDiary() {
        Diary diary = pendingDiary();
        diary.complete("already generated");
        when(diaryRepository.findById(1)).thenReturn(Optional.of(diary));
        DiaryGenerationProcessor processor = new DiaryGenerationProcessor(diaryRepository, diaryGenerator);

        processor.process(1);

        verify(diaryRepository).findById(1);
    }

    private Diary pendingDiary() {
        return Diary.create(CallRoom.create(null), LocalDate.of(2026, 8, 3));
    }
}
