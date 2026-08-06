package com.callmebaby.social.dto;

import com.callmebaby.parent.entity.Parent;
import com.callmebaby.social.entity.OAuthProvider;

/**
 * Result of resolving one OAuth identity to an application account.
 *
 * @param parent resolved active parent account
 * @param provider provider of the OAuth identity
 * @param created true when a new application account was created
 */
public record OAuthLoginResult(
        Parent parent,
        OAuthProvider provider,
        boolean created
) {
}
