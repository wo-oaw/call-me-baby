package com.callmebaby.parent.controller;

import com.callmebaby.auth.service.RefreshTokenCookieService;
import com.callmebaby.auth.service.OAuthReauthenticationCookieService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.common.response.ApiResponse;
import com.callmebaby.parent.dto.ParentResponse;
import com.callmebaby.parent.dto.ParentUpdateRequest;
import com.callmebaby.parent.service.ParentService;
import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/parents")
public class ParentController {
    private final ParentService parentService;
    private final RefreshTokenCookieService cookieService;
    private final OAuthReauthenticationCookieService reauthenticationCookieService;

    public ParentController(
            ParentService parentService,
            RefreshTokenCookieService cookieService,
            OAuthReauthenticationCookieService reauthenticationCookieService
    ) {
        this.parentService = parentService;
        this.cookieService = cookieService;
        this.reauthenticationCookieService = reauthenticationCookieService;
    }

    @GetMapping("/me")
    public ApiResponse<ParentResponse> getMyProfile(Authentication authentication) {
        return ApiResponse.success(parentService.getMyProfile(currentParentId(authentication)));
    }

    @PatchMapping("/me")
    public ApiResponse<ParentResponse> updateMyProfile(
            Authentication authentication,
            @Valid @RequestBody ParentUpdateRequest request
    ) {
        return ApiResponse.success(parentService.updateMyProfile(
                currentParentId(authentication),
                request
        ));
    }

    @DeleteMapping("/me")
    public ResponseEntity<Void> deactivateMyAccount(
            Authentication authentication,
            HttpServletResponse response
    ) {
        parentService.deactivateMyAccount(currentParentId(authentication));
        response.addHeader("Set-Cookie", cookieService.delete().toString());
        response.addHeader("Set-Cookie", reauthenticationCookieService.create().toString());
        return ResponseEntity.noContent().build();
    }

    private Integer currentParentId(Authentication authentication) {
        try {
            return Integer.valueOf(authentication.getName());
        } catch (NumberFormatException | NullPointerException exception) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
    }
}
