package com.callmebaby.social.service;

import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.entity.OAuthProvider;
import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class KakaoOAuthUserInfoAdapter extends AbstractOAuthUserInfoAdapter {

    @Override
    public OAuthProvider provider() {
        return OAuthProvider.KAKAO;
    }

    @Override
    public OAuthUserInfo adapt(Map<String, Object> attributes) {
        requireAttributes(attributes);
        Map<String, Object> kakaoAccount = nestedAttributes(attributes, "kakao_account");
        Map<String, Object> profile = nestedAttributes(kakaoAccount, "profile");

        return userInfo(
                provider(),
                attributes.get("id"),
                profile.get("nickname"),
                kakaoAccount.get("email"),
                profile.get("profile_image_url")
        );
    }

    private void requireAttributes(Map<String, Object> attributes) {
        if (attributes == null) {
            throw new IllegalArgumentException("Kakao OAuth attributes are missing");
        }
    }
}
