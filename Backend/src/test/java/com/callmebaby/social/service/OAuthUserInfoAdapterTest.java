package com.callmebaby.social.service;

import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.entity.OAuthProvider;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class OAuthUserInfoAdapterTest {
    private final OAuthUserInfoAdapterFactory factory = new OAuthUserInfoAdapterFactory(List.of(
            new KakaoOAuthUserInfoAdapter(),
            new NaverOAuthUserInfoAdapter(),
            new GoogleOAuthUserInfoAdapter()
    ));

    @Test
    void normalizesKakaoUserInfo() {
        OAuthUserInfo userInfo = factory.adapt("kakao", Map.of(
                "id", 123456789L,
                "kakao_account", Map.of(
                        "email", "kakao@example.com",
                        "profile", Map.of(
                                "nickname", "카카오 사용자",
                                "profile_image_url", "https://example.com/kakao.png"
                        )
                )
        ));

        assertEquals(OAuthProvider.KAKAO, userInfo.provider());
        assertEquals("123456789", userInfo.providerUserId());
        assertEquals("카카오 사용자", userInfo.name());
        assertEquals("kakao@example.com", userInfo.email());
        assertEquals("https://example.com/kakao.png", userInfo.profileImageUrl());
    }

    @Test
    void normalizesNaverUserInfoAndUsesNicknameWhenNameIsMissing() {
        OAuthUserInfo userInfo = factory.adapt(OAuthProvider.NAVER, Map.of(
                "response", Map.of(
                        "id", "naver-user-01",
                        "nickname", "네이버 사용자",
                        "email", "naver@example.com",
                        "profile_image", "https://example.com/naver.png"
                )
        ));

        assertEquals(OAuthProvider.NAVER, userInfo.provider());
        assertEquals("naver-user-01", userInfo.providerUserId());
        assertEquals("네이버 사용자", userInfo.name());
        assertEquals("naver@example.com", userInfo.email());
        assertEquals("https://example.com/naver.png", userInfo.profileImageUrl());
    }

    @Test
    void normalizesGoogleUserInfo() {
        OAuthUserInfo userInfo = factory.adapt("google", Map.of(
                "sub", "google-user-01",
                "name", "Google User",
                "email", "google@example.com",
                "picture", "https://example.com/google.png"
        ));

        assertEquals(OAuthProvider.GOOGLE, userInfo.provider());
        assertEquals("google-user-01", userInfo.providerUserId());
        assertEquals("Google User", userInfo.name());
        assertEquals("google@example.com", userInfo.email());
        assertEquals("https://example.com/google.png", userInfo.profileImageUrl());
    }

    @Test
    void allowsOptionalProfileAttributesToBeMissing() {
        OAuthUserInfo userInfo = factory.adapt("google", Map.of("sub", "google-user-01"));

        assertEquals("google-user-01", userInfo.providerUserId());
        assertNull(userInfo.name());
        assertNull(userInfo.email());
        assertNull(userInfo.profileImageUrl());
    }

    @Test
    void rejectsMissingProviderUserId() {
        assertThrows(IllegalArgumentException.class, () -> factory.adapt(
                "google",
                Map.of("name", "Google User")
        ));
    }

    @Test
    void rejectsUnsupportedProvider() {
        assertThrows(IllegalArgumentException.class, () -> factory.adapt(
                "facebook",
                Map.of("id", "facebook-user-01")
        ));
    }
}
