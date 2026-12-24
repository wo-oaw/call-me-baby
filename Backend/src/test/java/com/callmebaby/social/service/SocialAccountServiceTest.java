package com.callmebaby.social.service;

import com.callmebaby.parent.repository.ParentRepository;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.social.dto.OAuthAccountUpsertResult;
import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.entity.OAuthProvider;
import com.callmebaby.social.repository.SocialAccountRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
@ActiveProfiles("dev")
class SocialAccountServiceTest {
    @Autowired
    private SocialAccountService socialAccountService;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private SocialAccountRepository socialAccountRepository;

    @Test
    void createsParentAndSocialAccountTogetherForNewOAuthUser() {
        String providerUserId = "upsert-new-" + System.nanoTime();
        OAuthUserInfo userInfo = new OAuthUserInfo(
                OAuthProvider.GOOGLE,
                providerUserId,
                "신규 OAuth 사용자",
                "new@example.com",
                null
        );

        OAuthAccountUpsertResult result = socialAccountService.upsert(userInfo);

        assertTrue(result.created());
        assertNotNull(result.parentId());
        assertEquals(OAuthProvider.GOOGLE, result.provider());
        assertEquals("신규 OAuth 사용자", parentRepository.findById(result.parentId()).orElseThrow().getName());
        assertEquals(result.parentId(), socialAccountRepository
                .findByProviderAndProviderUserId(OAuthProvider.GOOGLE, providerUserId)
                .orElseThrow()
                .getParent()
                .getId());
    }

    @Test
    void returnsExistingParentWithoutCreatingDuplicateAccount() {
        String providerUserId = "upsert-existing-" + System.nanoTime();
        OAuthUserInfo userInfo = new OAuthUserInfo(
                OAuthProvider.KAKAO,
                providerUserId,
                "기존 OAuth 사용자",
                null,
                null
        );

        OAuthAccountUpsertResult first = socialAccountService.upsert(userInfo);
        OAuthAccountUpsertResult second = socialAccountService.upsert(userInfo);

        assertTrue(first.created());
        assertFalse(second.created());
        assertEquals(first.parentId(), second.parentId());
        assertEquals(1, socialAccountRepository.findAll().stream()
                .filter(account -> account.getProvider() == OAuthProvider.KAKAO)
                .filter(account -> account.getProviderUserId().equals(providerUserId))
                .count());
    }

    @Test
    void doesNotCreateNewAccountWhenTermsAreNotAgreed() {
        String providerUserId = "terms-required-" + System.nanoTime();
        OAuthUserInfo userInfo = new OAuthUserInfo(
                OAuthProvider.NAVER,
                providerUserId,
                "OAuth 사용자",
                null,
                null
        );

        BusinessException exception = org.junit.jupiter.api.Assertions.assertThrows(
                BusinessException.class,
                () -> socialAccountService.loginOrSignup(userInfo, false)
        );

        assertEquals("TERMS_NOT_AGREED", exception.errorCode().code());
        assertTrue(socialAccountRepository.findByProviderAndProviderUserId(
                OAuthProvider.NAVER,
                providerUserId
        ).isEmpty());
    }

    @Test
    void createsFreshAccountWhenWithdrawnSocialIdentityReturns() {
        String providerUserId = "withdrawn-returning-" + System.nanoTime();
        OAuthUserInfo userInfo = new OAuthUserInfo(
                OAuthProvider.GOOGLE,
                providerUserId,
                "재가입 OAuth 사용자",
                "returning@example.com",
                null
        );
        OAuthAccountUpsertResult original = socialAccountService.upsert(userInfo);
        Parent originalParent = parentRepository.findById(original.parentId()).orElseThrow();
        originalParent.deactivate();
        parentRepository.saveAndFlush(originalParent);

        OAuthAccountUpsertResult registeredAgain = socialAccountService.upsert(userInfo);

        assertTrue(registeredAgain.created());
        assertNotEquals(original.parentId(), registeredAgain.parentId());
        assertTrue(parentRepository.findById(registeredAgain.parentId()).orElseThrow().isAccountStatus());
        assertEquals(registeredAgain.parentId(), socialAccountRepository
                .findByProviderAndProviderUserId(OAuthProvider.GOOGLE, providerUserId)
                .orElseThrow()
                .getParent()
                .getId());
    }

    @Test
    void marksExistingActiveAccountAsNotNew() {
        String providerUserId = "active-login-" + System.nanoTime();
        OAuthUserInfo userInfo = new OAuthUserInfo(
                OAuthProvider.NAVER,
                providerUserId,
                "Active OAuth User",
                null,
                null
        );

        OAuthAccountUpsertResult first = socialAccountService.upsert(userInfo);
        OAuthAccountUpsertResult second = socialAccountService.upsert(userInfo);

        assertTrue(first.created());
        assertFalse(second.created());
        assertEquals(first.parentId(), second.parentId());
    }
}
