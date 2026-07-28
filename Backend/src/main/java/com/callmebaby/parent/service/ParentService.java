package com.callmebaby.parent.service;

import com.callmebaby.auth.service.RefreshTokenService;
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
    private final RefreshTokenService refreshTokenService;

    public ParentService(
            ParentRepository parentRepository,
            RefreshTokenService refreshTokenService
    ) {
        this.parentRepository = parentRepository;
        this.refreshTokenService = refreshTokenService;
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

    @Transactional
    public void deactivateMyAccount(Integer parentId) {
        Parent parent = findParent(parentId);
        parent.deactivate();
        refreshTokenService.revokeAllForParent(parentId);
    }

    private Parent findParent(Integer parentId) {
        Parent parent = parentRepository.findById(parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (!parent.isAccountStatus()) {
            throw new BusinessException(ErrorCode.ACCOUNT_INACTIVE);
        }
        return parent;
    }
}
