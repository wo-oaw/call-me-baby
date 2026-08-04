package com.callmebaby.auth.dto;

import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.entity.OAuthProvider;

public record OAuthLoginCodePayload(
        OAuthProvider provider,
        String providerUserId,
        String name,
        String email,
        String profileImageUrl
) {
    public static OAuthLoginCodePayload from(OAuthUserInfo userInfo) {
        return new OAuthLoginCodePayload(
                userInfo.provider(),
                userInfo.providerUserId(),
                userInfo.name(),
                userInfo.email(),
                userInfo.profileImageUrl()
        );
    }

    public OAuthUserInfo toUserInfo() {
        return new OAuthUserInfo(provider, providerUserId, name, email, profileImageUrl);
    }
}
