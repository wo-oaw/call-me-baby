package com.callmebaby.social.dto;

import com.callmebaby.social.entity.OAuthProvider;

/**
 * OAuth provider 응답을 서비스 내부에서 사용하는 공통 사용자 정보로 변환한 모델.
 *
 * <p>providerUserId는 계정 식별에 사용되므로 필수이고, 나머지 프로필 정보는
 * provider 동의 범위나 사용자 설정에 따라 없을 수 있다.</p>
 */
public record OAuthUserInfo(
        OAuthProvider provider,
        String providerUserId,
        String name,
        String email,
        String profileImageUrl
) {
}
