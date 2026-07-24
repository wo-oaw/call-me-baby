package com.callmebaby.social.service;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import com.callmebaby.social.dto.OAuthAccountUpsertResult;
import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.entity.SocialAccount;
import com.callmebaby.social.repository.SocialAccountRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SocialAccountService {
    private final ParentRepository parentRepository;
    private final SocialAccountRepository socialAccountRepository;

    public SocialAccountService(
            ParentRepository parentRepository,
            SocialAccountRepository socialAccountRepository
    ) {
        this.parentRepository = parentRepository;
        this.socialAccountRepository = socialAccountRepository;
    }

    @Transactional
    public OAuthAccountUpsertResult upsert(OAuthUserInfo userInfo) {
        if (userInfo == null || userInfo.provider() == null || userInfo.providerUserId() == null) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }

        SocialAccount socialAccount = socialAccountRepository
                .findByProviderAndProviderUserId(userInfo.provider(), userInfo.providerUserId())
                .orElse(null);

        if (socialAccount != null) {
            return new OAuthAccountUpsertResult(
                    socialAccount.getParent().getId(),
                    socialAccount.getProvider(),
                    false
            );
        }

        if (userInfo.name() == null || userInfo.name().isBlank()) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }

        Parent parent = parentRepository.save(Parent.create(userInfo.name()));
        socialAccount = socialAccountRepository.save(
                SocialAccount.create(parent, userInfo.provider(), userInfo.providerUserId())
        );

        return new OAuthAccountUpsertResult(parent.getId(), socialAccount.getProvider(), true);
    }
}
