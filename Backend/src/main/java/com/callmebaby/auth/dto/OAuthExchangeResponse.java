package com.callmebaby.auth.dto;

/**
 * OAuth login completion response. The refresh token remains an HttpOnly cookie.
 */
public record OAuthExchangeResponse(
        String accessToken,
        long accessTokenExpiresIn,
        long refreshTokenExpiresIn,
        Integer parentId,
        boolean isNewAccount
) {
    public static OAuthExchangeResponse from(OAuthExchangeResult result) {
        TokenResponse token = result.issuedToken().tokenResponse();
        return new OAuthExchangeResponse(
                token.accessToken(),
                token.accessTokenExpiresIn(),
                token.refreshTokenExpiresIn(),
                result.parentId(),
                result.isNewAccount()
        );
    }
}
