package com.callmebaby.interest.controller;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.common.response.ApiResponse;
import com.callmebaby.interest.dto.PostCallInterestAnalysisResponse;
import com.callmebaby.interest.dto.PostCallInterestDecisionRequest;
import com.callmebaby.interest.service.PostCallInterestAnalysisService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 통화 후 관심사 분석 API */
@Validated
@RestController
@RequestMapping("/api/call-rooms/{callRoomId}/interest-analysis")
public class PostCallInterestAnalysisController {
    private final PostCallInterestAnalysisService analysisService;

    /** 관심사 분석 API 구성 */
    public PostCallInterestAnalysisController(PostCallInterestAnalysisService analysisService) {
        this.analysisService = analysisService;
    }

    /** 분석 상태 조회 */
    @GetMapping
    public ApiResponse<PostCallInterestAnalysisResponse> get(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId
    ) {
        return ApiResponse.success(analysisService.get(currentParentId(authentication), callRoomId));
    }

    /** 분석 후보 일괄 결정 */
    @PutMapping("/decision")
    public ApiResponse<PostCallInterestAnalysisResponse> decide(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId,
            @Valid @RequestBody PostCallInterestDecisionRequest request
    ) {
        return ApiResponse.success(analysisService.decide(
                currentParentId(authentication),
                callRoomId,
                request
        ));
    }

    /** 분석 화면 종료 */
    @PostMapping("/dismiss")
    public ApiResponse<PostCallInterestAnalysisResponse> dismiss(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId
    ) {
        return ApiResponse.success(analysisService.dismiss(currentParentId(authentication), callRoomId));
    }

    /** 현재 부모 식별 */
    private Integer currentParentId(Authentication authentication) {
        try {
            return Integer.valueOf(authentication.getName());
        } catch (NumberFormatException | NullPointerException exception) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
    }
}
