package com.callmebaby.profileimage.service;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DefaultProfileImagePolicyTest {
    private final DefaultProfileImagePolicy policy = new DefaultProfileImagePolicy();

    @Test
    void exposesOrderedDefaultProfileImageKeys() {
        assertThat(policy.defaultProfileImageKeys())
                .hasSize(9)
                .containsExactly(
                        "profiles/default/profile-image-01.png",
                        "profiles/default/profile-image-02.png",
                        "profiles/default/profile-image-03.png",
                        "profiles/default/profile-image-04.png",
                        "profiles/default/profile-image-05.png",
                        "profiles/default/profile-image-06.png",
                        "profiles/default/profile-image-07.png",
                        "profiles/default/profile-image-08.png",
                        "profiles/default/profile-image-09.png"
                );
    }

    @Test
    void acceptsOnlyConfiguredDefaultProfileImageKeys() {
        assertThat(policy.isDefaultProfileImageKey("profiles/default/profile-image-01.png")).isTrue();
        assertThat(policy.isDefaultProfileImageKey("profiles/default/profile-image-10.png")).isFalse();
        assertThat(policy.isDefaultProfileImageKey("../profile-image-01.png")).isFalse();
        assertThat(policy.isDefaultProfileImageKey(null)).isFalse();
    }

    @Test
    void requiresDefaultProfileImageKey() {
        assertThat(policy.requireDefaultProfileImageKey(" profiles/default/profile-image-09.png "))
                .isEqualTo("profiles/default/profile-image-09.png");

        assertThatThrownBy(() -> policy.requireDefaultProfileImageKey("profiles/default/custom.png"))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_REQUEST);
    }
}
