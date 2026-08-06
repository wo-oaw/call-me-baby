package com.callmebaby.auth.service;

import com.callmebaby.auth.config.RefreshTokenProperties;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class OAuthReauthenticationCookieServiceTest {

    private final OAuthReauthenticationCookieService service =
            new OAuthReauthenticationCookieService(
                    new RefreshTokenProperties(1209600, "refresh_token", true, "Lax", "/api/auth")
            );

    @Test
    void createsShortLivedHttpOnlyReauthenticationCookie() {
        String cookie = service.create().toString();

        assertThat(cookie)
                .contains("oauth_reauth_required=1")
                .contains("Max-Age=600")
                .contains("Path=/api/auth/oauth")
                .contains("Secure")
                .contains("HttpOnly")
                .contains("SameSite=Lax");
        assertThat(service.isRequired("1")).isTrue();
        assertThat(service.isRequired("0")).isFalse();
    }

    @Test
    void deletesReauthenticationCookie() {
        assertThat(service.delete().toString())
                .contains("oauth_reauth_required=")
                .contains("Max-Age=0")
                .contains("Path=/api/auth/oauth");
    }
}
