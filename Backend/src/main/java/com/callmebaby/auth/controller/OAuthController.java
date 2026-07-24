package com.callmebaby.auth.controller;

import com.callmebaby.auth.dto.IssuedToken;
import com.callmebaby.auth.dto.OAuthExchangeRequest;
import com.callmebaby.auth.service.OAuthCallbackService;
import com.callmebaby.auth.service.RefreshTokenCookieService;
import com.callmebaby.common.response.ApiResponse;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;

@RestController
@RequestMapping("/api/auth/oauth")
public class OAuthController {
    private final OAuthCallbackService oauthCallbackService;
    private final RefreshTokenCookieService cookieService;

    public OAuthController(
            OAuthCallbackService oauthCallbackService,
            RefreshTokenCookieService cookieService
    ) {
        this.oauthCallbackService = oauthCallbackService;
        this.cookieService = cookieService;
    }

    @GetMapping("/{provider}/authorize")
    public ResponseEntity<Void> authorize(@PathVariable String provider) {
        return redirect(oauthCallbackService.start(provider));
    }

    @GetMapping("/{provider}/callback")
    public ResponseEntity<Void> callback(
            @PathVariable String provider,
            @RequestParam(required = false) String code,
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String error
    ) {
        URI redirectUri = error == null || error.isBlank()
                ? oauthCallbackService.handleCallback(provider, code, state)
                : oauthCallbackService.handleError(provider, state);
        return redirect(redirectUri);
    }

    @PostMapping("/exchange")
    public ResponseEntity<ApiResponse<com.callmebaby.auth.dto.TokenResponse>> exchange(
            @Valid @RequestBody OAuthExchangeRequest request,
            HttpServletResponse response
    ) {
        IssuedToken issuedToken = oauthCallbackService.exchange(
                request.loginCode(),
                request.isTermsAgreed()
        );
        response.addHeader("Set-Cookie", cookieService.create(issuedToken.refreshToken()).toString());
        return ResponseEntity.ok(ApiResponse.success(issuedToken.tokenResponse()));
    }

    private ResponseEntity<Void> redirect(URI uri) {
        return ResponseEntity.status(HttpStatus.FOUND)
                .location(uri)
                .build();
    }
}
