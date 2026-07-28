package com.callmebaby.interest.controller;

import com.callmebaby.common.response.ApiResponse;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.interest.dto.ChildInterestListResponse;
import com.callmebaby.interest.dto.InterestListResponse;
import com.callmebaby.interest.dto.InterestSuggestionDecisionRequest;
import com.callmebaby.interest.dto.InterestSuggestionListResponse;
import com.callmebaby.interest.dto.InterestSuggestionResponse;
import com.callmebaby.interest.dto.ReplaceInterestsRequest;
import com.callmebaby.interest.service.InterestService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;

@Validated
@RestController
@RequestMapping("/api")
public class InterestController {
    private final InterestService interestService;

    public InterestController(InterestService interestService) {
        this.interestService = interestService;
    }

    @GetMapping("/interests")
    public ApiResponse<InterestListResponse> getInterests(
            @RequestParam(name = "default", defaultValue = "true") boolean defaultInterest,
            @RequestParam(defaultValue = "true") boolean active
    ) {
        return ApiResponse.success(interestService.getInterests(defaultInterest, active));
    }

    @GetMapping("/children/{childId}/interests")
    public ApiResponse<ChildInterestListResponse> getChildInterests(
            Authentication authentication,
            @PathVariable @Positive Integer childId
    ) {
        return ApiResponse.success(interestService.getChildInterests(currentParentId(authentication), childId));
    }

    @PutMapping("/children/{childId}/interests")
    public ApiResponse<ChildInterestListResponse> replaceChildInterests(
            Authentication authentication,
            @PathVariable @Positive Integer childId,
            @Valid @RequestBody ReplaceInterestsRequest request
    ) {
        return ApiResponse.success(interestService.replaceChildInterests(
                currentParentId(authentication),
                childId,
                request
        ));
    }

    @GetMapping("/children/{childId}/interest-suggestions")
    public ApiResponse<InterestSuggestionListResponse> getInterestSuggestions(
            Authentication authentication,
            @PathVariable @Positive Integer childId
    ) {
        return ApiResponse.success(interestService.getInterestSuggestions(
                currentParentId(authentication),
                childId
        ));
    }

    @PatchMapping("/children/{childId}/interest-suggestions/{interestId}")
    public ApiResponse<InterestSuggestionResponse> decideInterestSuggestion(
            Authentication authentication,
            @PathVariable @Positive Integer childId,
            @PathVariable @Positive Integer interestId,
            @Valid @RequestBody InterestSuggestionDecisionRequest request
    ) {
        return ApiResponse.success(interestService.decideInterestSuggestion(
                currentParentId(authentication),
                childId,
                interestId,
                request
        ));
    }

    private Integer currentParentId(Authentication authentication) {
        try {
            return Integer.valueOf(authentication.getName());
        } catch (NumberFormatException | NullPointerException exception) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
    }
}
