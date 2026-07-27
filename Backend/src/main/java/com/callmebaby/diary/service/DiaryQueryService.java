package com.callmebaby.diary.service;

import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.diary.dto.DiaryListResponse;
import com.callmebaby.diary.dto.DiaryResponse;
import com.callmebaby.diary.repository.DiaryRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class DiaryQueryService {
    private final DiaryRepository diaryRepository;
    private final ChildRepository childRepository;

    public DiaryQueryService(
            DiaryRepository diaryRepository,
            ChildRepository childRepository
    ) {
        this.diaryRepository = diaryRepository;
        this.childRepository = childRepository;
    }

    public DiaryListResponse getDiaries(Integer parentId, Integer childId, int page, int size) {
        if (!childRepository.existsByIdAndParent_Id(childId, parentId)) {
            throw new BusinessException(ErrorCode.RESOURCE_NOT_FOUND);
        }

        return DiaryListResponse.from(diaryRepository
                .findAllByCallRoom_Child_IdAndCallRoom_Child_Parent_IdOrderByDiaryDateDescIdDesc(
                        childId,
                        parentId,
                        PageRequest.of(page, size)
                ));
    }

    public DiaryResponse getDiary(Integer parentId, Integer diaryId) {
        return diaryRepository.findByIdAndCallRoom_Child_Parent_Id(diaryId, parentId)
                .map(DiaryResponse::from)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }
}
