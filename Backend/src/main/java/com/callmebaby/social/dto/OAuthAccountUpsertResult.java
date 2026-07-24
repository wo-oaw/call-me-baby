package com.callmebaby.social.dto;

import com.callmebaby.social.entity.OAuthProvider;

public record OAuthAccountUpsertResult(
        Integer parentId,
        OAuthProvider provider,
        boolean created
) {
}
