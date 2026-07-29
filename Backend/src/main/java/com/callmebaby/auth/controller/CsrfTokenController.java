package com.callmebaby.auth.controller;

import com.callmebaby.auth.dto.CsrfTokenResponse;
import com.callmebaby.common.response.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class CsrfTokenController {

    @GetMapping("/csrf")
    public ApiResponse<CsrfTokenResponse> csrf(HttpServletRequest request) {
        CsrfToken csrfToken = (CsrfToken) request.getAttribute(CsrfToken.class.getName());
        if (csrfToken == null) {
            throw new IllegalStateException("CSRF token is not available");
        }

        return ApiResponse.success(new CsrfTokenResponse(
                csrfToken.getToken(),
                csrfToken.getHeaderName()
        ));
    }
}
