package com.callmebaby.diary.dto;

import java.util.List;
import java.util.function.Function;

import com.callmebaby.diary.entity.Diary;
import org.springframework.data.domain.Page;

public record DiaryListResponse(
        List<DiarySummaryResponse> items,
        int page,
        int size,
        long totalElements,
        int totalPages
) {
    public static DiaryListResponse from(Page<Diary> diaries) {
        return from(diaries, diary -> null);
    }

    public static DiaryListResponse from(Page<Diary> diaries, Function<Diary, String> drawingUrlResolver) {
        return new DiaryListResponse(
                diaries.getContent().stream()
                        .map(diary -> DiarySummaryResponse.from(diary, drawingUrlResolver.apply(diary)))
                        .toList(),
                diaries.getNumber(),
                diaries.getSize(),
                diaries.getTotalElements(),
                diaries.getTotalPages()
        );
    }
}
