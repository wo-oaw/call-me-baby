package com.callmebaby.auth.controller;

import com.callmebaby.auth.dto.IssuedToken;
import com.callmebaby.auth.dto.TokenResponse;
import com.callmebaby.auth.service.RefreshTokenCookieService;
import com.callmebaby.auth.service.RefreshTokenService;
import com.callmebaby.common.response.ApiResponse;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class RefreshTokenController {
    private static final String REFRESH_TOKEN_COOKIE = "refresh_token";

    private final RefreshTokenService refreshTokenService;
    private final RefreshTokenCookieService cookieService;

    public RefreshTokenController(
            RefreshTokenService refreshTokenService,
            RefreshTokenCookieService cookieService
    ) {
        this.refreshTokenService = refreshTokenService;
        this.cookieService = cookieService;
    }

    @PostMapping("/refresh")
    public ResponseEntity<ApiResponse<TokenResponse>> refresh(
            @CookieValue(name = REFRESH_TOKEN_COOKIE, required = false) String rawRefreshToken,
            HttpServletResponse response
    ) {
        IssuedToken issuedToken = refreshTokenService.rotate(rawRefreshToken);
        response.addHeader("Set-Cookie", cookieService.create(issuedToken.refreshToken()).toString());
        return ResponseEntity.ok(ApiResponse.success(issuedToken.tokenResponse()));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(
            @CookieValue(name = REFRESH_TOKEN_COOKIE, required = false) String rawRefreshToken,
            HttpServletResponse response
    ) {
        refreshTokenService.logout(rawRefreshToken);
        response.addHeader("Set-Cookie", cookieService.delete().toString());
        return ResponseEntity.noContent().build();
    }
}
