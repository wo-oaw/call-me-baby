package com.callmebaby.social.service;

import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.entity.OAuthProvider;
import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class GoogleOAuthUserInfoAdapter extends AbstractOAuthUserInfoAdapter {

    @Override
    public OAuthProvider provider() {
        return OAuthProvider.GOOGLE;
    }

    @Override
    public OAuthUserInfo adapt(Map<String, Object> attributes) {
        if (attributes == null) {
            throw new IllegalArgumentException("Google OAuth attributes are missing");
        }

        return userInfo(
                provider(),
                attributes.get("sub"),
                attributes.get("name"),
                attributes.get("email"),
                attributes.get("picture")
        );
    }
}
