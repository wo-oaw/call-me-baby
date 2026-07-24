package com.callmebaby.auth.controller;

import com.callmebaby.auth.dto.OAuthCallbackResponse;
import com.callmebaby.auth.service.OAuthCallbackService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.common.response.ApiResponse;
import com.callmebaby.social.dto.OAuthAccountUpsertResult;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth/oauth")
public class OAuthController {
    private final OAuthCallbackService oauthCallbackService;

    public OAuthController(OAuthCallbackService oauthCallbackService) {
        this.oauthCallbackService = oauthCallbackService;
    }

    @GetMapping("/{provider}/callback")
    public ResponseEntity<ApiResponse<OAuthCallbackResponse>> handleCallback(
            @PathVariable String provider,
            @RequestParam(required = false) String code,
            @RequestParam(required = false) String error
    ) {
        if (error != null && !error.isBlank()) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }

        OAuthAccountUpsertResult result = oauthCallbackService.handle(provider, code);
        return ResponseEntity.ok(ApiResponse.success(OAuthCallbackResponse.from(result)));
    }
}
