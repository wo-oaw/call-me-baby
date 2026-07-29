package com.callmebaby.diary.dto;

import java.util.List;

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
        return new DiaryListResponse(
                diaries.getContent().stream()
                        .map(DiarySummaryResponse::from)
                        .toList(),
                diaries.getNumber(),
                diaries.getSize(),
                diaries.getTotalElements(),
                diaries.getTotalPages()
        );
    }
}
