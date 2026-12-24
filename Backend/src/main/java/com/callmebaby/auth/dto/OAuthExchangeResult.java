package com.callmebaby.auth.dto;

/**
 * OAuth exchange result used internally to build the HTTP response and cookie.
 */
public record OAuthExchangeResult(
        IssuedToken issuedToken,
        Integer parentId,
        boolean isNewAccount
) {
}
