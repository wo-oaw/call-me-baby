package com.callmebaby.parent.service;

import com.callmebaby.auth.service.RefreshTokenService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.parent.dto.ParentResponse;
import com.callmebaby.parent.dto.ParentUpdateRequest;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import com.callmebaby.social.repository.SocialAccountRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

@Service
public class ParentService {
    private final ParentRepository parentRepository;
    private final SocialAccountRepository socialAccountRepository;
    private final RefreshTokenService refreshTokenService;

    public ParentService(
            ParentRepository parentRepository,
            SocialAccountRepository socialAccountRepository,
            RefreshTokenService refreshTokenService
    ) {
        this.parentRepository = parentRepository;
        this.socialAccountRepository = socialAccountRepository;
        this.refreshTokenService = refreshTokenService;
    }

    @Transactional(readOnly = true)
    public ParentResponse getMyProfile(Integer parentId) {
        Parent parent = findParent(parentId);
        return toResponse(parent);
    }

    @Transactional
    public ParentResponse updateMyProfile(Integer parentId, ParentUpdateRequest request) {
        Parent parent = findParent(parentId);
        parent.updateProfile(request.name());
        return toResponse(parent);
    }

    @Transactional
    public void deactivateMyAccount(Integer parentId) {
        Parent parent = parentRepository.findById(parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (parent.isAccountStatus()) {
            parent.deactivate();
        }
        socialAccountRepository.deleteAllByParent_Id(parentId);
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

    private ParentResponse toResponse(Parent parent) {
        String provider = socialAccountRepository
                .findFirstByParent_IdOrderByIdAsc(parent.getId())
                .map(account -> account.getProvider().name().toLowerCase(Locale.ROOT))
                .orElse(null);
        return ParentResponse.from(parent, provider);
    }
}
