package com.callmebaby.social.service;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import com.callmebaby.social.dto.OAuthAccountUpsertResult;
import com.callmebaby.social.dto.OAuthLoginResult;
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
        OAuthLoginResult result = loginOrSignupResult(userInfo, termsAgreed);
        return new OAuthAccountUpsertResult(
                result.parent().getId(),
                result.provider(),
                result.created()
        );
    }

    @Transactional
    public Parent loginOrSignup(OAuthUserInfo userInfo, boolean termsAgreed) {
        return loginOrSignupResult(userInfo, termsAgreed).parent();
    }

    @Transactional
    public OAuthLoginResult loginOrSignupResult(OAuthUserInfo userInfo, boolean termsAgreed) {
        if (userInfo == null || userInfo.provider() == null || userInfo.providerUserId() == null) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }

        SocialAccount socialAccount = socialAccountRepository
                .findByProviderAndProviderUserId(userInfo.provider(), userInfo.providerUserId())
                .orElse(null);

        if (socialAccount != null) {
            if (socialAccount.getParent().isAccountStatus()) {
                return new OAuthLoginResult(
                        socialAccount.getParent(),
                        userInfo.provider(),
                        false
                );
            }

            // Legacy withdrawals may still own the provider identity. Remove
            // that stale link so the same social identity can register a new,
            // empty parent account without restoring withdrawn data.
            socialAccountRepository.delete(socialAccount);
            socialAccountRepository.flush();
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
        return new OAuthLoginResult(parent, userInfo.provider(), true);
    }
}
