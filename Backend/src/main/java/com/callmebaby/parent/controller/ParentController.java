package com.callmebaby.parent.controller;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.common.response.ApiResponse;
import com.callmebaby.parent.dto.ParentProfileResponse;
import com.callmebaby.parent.service.ParentQueryService;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/parents")
public class ParentController {
    private final ParentQueryService parentQueryService;

    public ParentController(ParentQueryService parentQueryService) {
        this.parentQueryService = parentQueryService;
    }

    @GetMapping("/me")
    public ApiResponse<ParentProfileResponse> getCurrentParent(
            Authentication authentication
    ) {
        return ApiResponse.success(
                parentQueryService.getCurrentParent(currentParentId(authentication))
        );
    }

    private Integer currentParentId(Authentication authentication) {
        try {
            return Integer.valueOf(authentication.getName());
        } catch (NumberFormatException exception) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
    }
}
