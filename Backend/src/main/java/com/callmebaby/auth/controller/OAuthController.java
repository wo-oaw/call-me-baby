package com.callmebaby.auth.controller;

import com.callmebaby.auth.dto.OAuthExchangeResponse;
import com.callmebaby.auth.dto.OAuthExchangeResult;
import com.callmebaby.auth.dto.OAuthExchangeRequest;
import com.callmebaby.auth.service.OAuthCallbackService;
import com.callmebaby.auth.service.OAuthReauthenticationCookieService;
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
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;

@RestController
@RequestMapping("/api/auth/oauth")
public class OAuthController {
    private final OAuthCallbackService oauthCallbackService;
    private final RefreshTokenCookieService cookieService;
    private final OAuthReauthenticationCookieService reauthenticationCookieService;

    public OAuthController(
            OAuthCallbackService oauthCallbackService,
            RefreshTokenCookieService cookieService,
            OAuthReauthenticationCookieService reauthenticationCookieService
    ) {
        this.oauthCallbackService = oauthCallbackService;
        this.cookieService = cookieService;
        this.reauthenticationCookieService = reauthenticationCookieService;
    }

    @GetMapping("/{provider}/authorize")
    public ResponseEntity<Void> authorize(
            @PathVariable String provider,
            @CookieValue(name = OAuthReauthenticationCookieService.COOKIE_NAME, required = false)
            String reauthenticationRequired
    ) {
        return redirect(oauthCallbackService.start(
                provider,
                reauthenticationCookieService.isRequired(reauthenticationRequired)
        ));
    }

    @GetMapping("/{provider}/callback")
    public ResponseEntity<Void> callback(
            @PathVariable String provider,
            @RequestParam(required = false) String code,
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String error,
            @CookieValue(name = OAuthReauthenticationCookieService.COOKIE_NAME, required = false)
            String reauthenticationRequired
    ) {
        URI redirectUri = error == null || error.isBlank()
                ? oauthCallbackService.handleCallback(provider, code, state)
                : oauthCallbackService.handleError(provider, state);
        if (reauthenticationCookieService.isRequired(reauthenticationRequired)) {
            return redirect(redirectUri, reauthenticationCookieService.delete());
        }
        return redirect(redirectUri);
    }

    @PostMapping("/exchange")
    public ResponseEntity<ApiResponse<OAuthExchangeResponse>> exchange(
            @Valid @RequestBody OAuthExchangeRequest request,
            HttpServletResponse response
    ) {
        OAuthExchangeResult result = oauthCallbackService.exchange(
                request.loginCode(),
                request.isTermsAgreed()
        );
        response.addHeader("Set-Cookie", cookieService.create(
                result.issuedToken().refreshToken()
        ).toString());
        return ResponseEntity.ok(ApiResponse.success(OAuthExchangeResponse.from(result)));
    }

    private ResponseEntity<Void> redirect(URI uri) {
        return ResponseEntity.status(HttpStatus.FOUND)
                .location(uri)
                .build();
    }

    private ResponseEntity<Void> redirect(URI uri, org.springframework.http.ResponseCookie cookie) {
        return ResponseEntity.status(HttpStatus.FOUND)
                .location(uri)
                .header("Set-Cookie", cookie.toString())
                .build();
    }
}
