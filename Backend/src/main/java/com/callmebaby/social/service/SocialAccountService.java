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
        return upsert(userInfo, true);
    }

    @Transactional
    public OAuthAccountUpsertResult upsert(OAuthUserInfo userInfo, boolean termsAgreed) {
        boolean existed = userInfo != null
                && userInfo.provider() != null
                && userInfo.providerUserId() != null
                && socialAccountRepository.findByProviderAndProviderUserId(
                userInfo.provider(), userInfo.providerUserId()).isPresent();
        Parent parent = loginOrSignup(userInfo, termsAgreed);
        return new OAuthAccountUpsertResult(parent.getId(), userInfo.provider(), !existed);
    }

    @Transactional
    public Parent loginOrSignup(OAuthUserInfo userInfo, boolean termsAgreed) {
        if (userInfo == null || userInfo.provider() == null || userInfo.providerUserId() == null) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }

        SocialAccount socialAccount = socialAccountRepository
                .findByProviderAndProviderUserId(userInfo.provider(), userInfo.providerUserId())
                .orElse(null);

        if (socialAccount != null) {
            if (!socialAccount.getParent().isAccountStatus()) {
                throw new BusinessException(ErrorCode.ACCOUNT_INACTIVE);
            }
            return socialAccount.getParent();
        }

        if (userInfo.name() == null || userInfo.name().isBlank()) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }

        if (!termsAgreed) {
            throw new BusinessException(ErrorCode.TERMS_NOT_AGREED);
        }

        Parent parent = parentRepository.save(Parent.create(userInfo.name()));
        socialAccountRepository.save(
                SocialAccount.create(parent, userInfo.provider(), userInfo.providerUserId())
        );
        return parent;
    }
}
