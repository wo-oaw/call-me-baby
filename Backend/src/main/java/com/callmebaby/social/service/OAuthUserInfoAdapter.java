package com.callmebaby.social.service;

import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.entity.OAuthProvider;

import java.util.Map;

/** OAuth provider별 응답을 공통 사용자 정보로 변환하는 adapter. */
public interface OAuthUserInfoAdapter {

    OAuthProvider provider();

    OAuthUserInfo adapt(Map<String, Object> attributes);
}
