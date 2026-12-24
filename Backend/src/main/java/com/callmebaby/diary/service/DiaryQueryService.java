package com.callmebaby.diary.service;

import java.time.LocalDate;

import com.callmebaby.callroom.service.DrawingStorageService;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.diary.dto.DiaryListResponse;
import com.callmebaby.diary.dto.DiaryResponse;
import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.repository.DiaryRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class DiaryQueryService {
    private final DiaryRepository diaryRepository;
    private final ChildRepository childRepository;
    private final DrawingStorageService drawingStorageService;
    private final DiaryRegenerationSourceStore regenerationSourceStore;

    public DiaryQueryService(
            DiaryRepository diaryRepository,
            ChildRepository childRepository,
            DrawingStorageService drawingStorageService,
            DiaryRegenerationSourceStore regenerationSourceStore
    ) {
        this.diaryRepository = diaryRepository;
        this.childRepository = childRepository;
        this.drawingStorageService = drawingStorageService;
        this.regenerationSourceStore = regenerationSourceStore;
    }

    public DiaryListResponse getDiaries(Integer parentId, Integer childId, int page, int size) {
        return getDiaries(parentId, childId, null, page, size);
    }

    public DiaryListResponse getDiaries(
            Integer parentId,
            Integer childId,
            LocalDate diaryDate,
            int page,
            int size
    ) {
        if (childId != null && !childRepository.existsByIdAndParent_Id(childId, parentId)) {
            throw new BusinessException(ErrorCode.RESOURCE_NOT_FOUND);
        }

        return DiaryListResponse.from(
                diaryRepository.findAllByParentAndOptionalFilters(
                                parentId,
                                childId,
                                diaryDate,
                                PageRequest.of(page, size)
                        ),
                this::drawingUrl
        );
    }

    public DiaryResponse getDiary(Integer parentId, Integer diaryId) {
        return diaryRepository.findByIdAndCallRoom_Child_Parent_Id(diaryId, parentId)
                .map(diary -> DiaryResponse.from(
                        diary,
                        drawingUrl(diary),
                        regenerationSourceStore.getRemainingAttempts(diary.getId())
                ))
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    private String drawingUrl(Diary diary) {
        String drawingObjectKey = diary.getDrawingObjectKey();
        if (drawingObjectKey == null || drawingObjectKey.isBlank()) {
            return null;
        }
        return drawingStorageService.issueDownloadUrl(drawingObjectKey);
    }
}
