package com.callmebaby.parent.service;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.parent.dto.ParentResponse;
import com.callmebaby.parent.dto.ParentUpdateRequest;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ParentService {
    private final ParentRepository parentRepository;

    public ParentService(ParentRepository parentRepository) {
        this.parentRepository = parentRepository;
    }

    @Transactional(readOnly = true)
    public ParentResponse getMyProfile(Integer parentId) {
        return ParentResponse.from(findParent(parentId));
    }

    @Transactional
    public ParentResponse updateMyProfile(Integer parentId, ParentUpdateRequest request) {
        Parent parent = findParent(parentId);
        parent.updateProfile(request.name());
        return ParentResponse.from(parent);
    }

    private Parent findParent(Integer parentId) {
        return parentRepository.findById(parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }
}
