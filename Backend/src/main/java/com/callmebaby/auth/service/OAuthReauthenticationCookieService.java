package com.callmebaby.auth.service;

import com.callmebaby.auth.config.RefreshTokenProperties;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Service;

import java.time.Duration;

/**
 * Marks that the next social login must be re-authenticated at the provider.
 *
 * <p>The cookie is intentionally scoped to the backend OAuth endpoints. It is
 * not an authentication credential; it only carries the short-lived intent
 * created after a local account withdrawal.</p>
 */
@Service
public class OAuthReauthenticationCookieService {
    public static final String COOKIE_NAME = "oauth_reauth_required";
    private static final String COOKIE_PATH = "/api/auth/oauth";
    private static final String REQUIRED_VALUE = "1";
    private static final Duration MAX_AGE = Duration.ofMinutes(10);

    private final RefreshTokenProperties refreshTokenProperties;

    public OAuthReauthenticationCookieService(RefreshTokenProperties refreshTokenProperties) {
        this.refreshTokenProperties = refreshTokenProperties;
    }

    public ResponseCookie create() {
        return baseCookie(REQUIRED_VALUE)
                .maxAge(MAX_AGE)
                .build();
    }

    public ResponseCookie delete() {
        return baseCookie("")
                .maxAge(Duration.ZERO)
                .build();
    }

    public boolean isRequired(String value) {
        return REQUIRED_VALUE.equals(value);
    }

    private ResponseCookie.ResponseCookieBuilder baseCookie(String value) {
        return ResponseCookie.from(COOKIE_NAME, value)
                .httpOnly(true)
                .secure(refreshTokenProperties.secure())
                .sameSite(refreshTokenProperties.sameSite())
                .path(COOKIE_PATH);
    }
}
