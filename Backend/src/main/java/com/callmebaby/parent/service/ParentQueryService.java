package com.callmebaby.parent.service;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.parent.dto.ParentProfileResponse;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import com.callmebaby.social.repository.SocialAccountRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

@Service
public class ParentQueryService {
    private final ParentRepository parentRepository;
    private final SocialAccountRepository socialAccountRepository;

    public ParentQueryService(
            ParentRepository parentRepository,
            SocialAccountRepository socialAccountRepository
    ) {
        this.parentRepository = parentRepository;
        this.socialAccountRepository = socialAccountRepository;
    }

    @Transactional(readOnly = true)
    public ParentProfileResponse getCurrentParent(Integer parentId) {
        Parent parent = parentRepository.findById(parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        String provider = socialAccountRepository
                .findFirstByParent_IdOrderByIdAsc(parentId)
                .map(account -> account.getProvider().name().toLowerCase(Locale.ROOT))
                .orElse(null);

        return new ParentProfileResponse(
                parent.getId(),
                parent.getName(),
                parent.isAccountStatus(),
                provider
        );
    }
}
