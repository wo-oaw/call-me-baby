package com.callmebaby.profileimage.service;

import java.util.List;
import java.util.stream.IntStream;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.springframework.stereotype.Service;

@Service
public class DefaultProfileImagePolicy {
    private static final String DEFAULT_PROFILE_IMAGE_PREFIX = "profiles/default/";
    private static final int DEFAULT_PROFILE_IMAGE_COUNT = 9;
    private static final List<String> DEFAULT_PROFILE_IMAGE_KEYS = IntStream
            .rangeClosed(1, DEFAULT_PROFILE_IMAGE_COUNT)
            .mapToObj(index -> DEFAULT_PROFILE_IMAGE_PREFIX + "profile-image-%02d.png".formatted(index))
            .toList();

    public List<String> defaultProfileImageKeys() {
        return DEFAULT_PROFILE_IMAGE_KEYS;
    }

    public boolean isDefaultProfileImageKey(String profileImageKey) {
        if (profileImageKey == null) {
            return false;
        }
        return DEFAULT_PROFILE_IMAGE_KEYS.contains(profileImageKey.trim());
    }

    public String requireDefaultProfileImageKey(String profileImageKey) {
        if (!isDefaultProfileImageKey(profileImageKey)) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }
        return profileImageKey.trim();
    }
}
