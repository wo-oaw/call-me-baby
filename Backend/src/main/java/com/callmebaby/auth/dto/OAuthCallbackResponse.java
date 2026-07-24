package com.callmebaby.auth.dto;

import com.callmebaby.social.dto.OAuthAccountUpsertResult;
import com.callmebaby.social.entity.OAuthProvider;

public record OAuthCallbackResponse(
        Integer parentId,
        OAuthProvider provider,
        boolean created
) {
    public static OAuthCallbackResponse from(OAuthAccountUpsertResult result) {
        return new OAuthCallbackResponse(result.parentId(), result.provider(), result.created());
    }
}
