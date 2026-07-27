package com.callmebaby.diary.service;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.diary.dto.MemoResponse;
import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.repository.DiaryRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DiaryMemoService {
    private final DiaryRepository diaryRepository;

    public DiaryMemoService(DiaryRepository diaryRepository) {
        this.diaryRepository = diaryRepository;
    }

    @Transactional(readOnly = true)
    public MemoResponse getMemo(Integer parentId, Integer diaryId) {
        return MemoResponse.from(getOwnedDiary(parentId, diaryId));
    }

    @Transactional
    public MemoResponse saveMemo(Integer parentId, Integer diaryId, String memoContent) {
        Diary diary = getOwnedDiary(parentId, diaryId);
        diary.saveMemo(memoContent);
        return MemoResponse.from(diary);
    }

    @Transactional
    public void deleteMemo(Integer parentId, Integer diaryId) {
        Diary diary = getOwnedDiary(parentId, diaryId);
        diary.deleteMemo();
    }

    private Diary getOwnedDiary(Integer parentId, Integer diaryId) {
        return diaryRepository.findByIdAndCallRoom_Child_Parent_Id(diaryId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }
}
