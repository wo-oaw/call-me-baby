package com.callmebaby.social.service;

import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.entity.OAuthProvider;
import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class NaverOAuthUserInfoAdapter extends AbstractOAuthUserInfoAdapter {

    @Override
    public OAuthProvider provider() {
        return OAuthProvider.NAVER;
    }

    @Override
    public OAuthUserInfo adapt(Map<String, Object> attributes) {
        if (attributes == null) {
            throw new IllegalArgumentException("Naver OAuth attributes are missing");
        }

        Map<String, Object> response = nestedAttributes(attributes, "response");
        return userInfo(
                provider(),
                response.get("id"),
                firstNonBlank(response.get("name"), response.get("nickname")),
                response.get("email"),
                response.get("profile_image")
        );
    }

    private Object firstNonBlank(Object first, Object second) {
        String firstValue = optionalString(first);
        return firstValue != null ? firstValue : second;
    }
}
