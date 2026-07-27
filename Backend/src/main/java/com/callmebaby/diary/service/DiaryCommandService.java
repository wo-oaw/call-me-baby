package com.callmebaby.diary.service;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.repository.DiaryRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DiaryCommandService {
    private final DiaryRepository diaryRepository;

    public DiaryCommandService(DiaryRepository diaryRepository) {
        this.diaryRepository = diaryRepository;
    }

    @Transactional
    public void deleteDiary(Integer parentId, Integer diaryId) {
        Diary diary = diaryRepository.findByIdAndCallRoom_Child_Parent_Id(diaryId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        diaryRepository.delete(diary);
    }
}
