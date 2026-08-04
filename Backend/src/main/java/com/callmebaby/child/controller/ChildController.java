package com.callmebaby.child.controller;

import com.callmebaby.child.dto.ChildCreateRequest;
import com.callmebaby.child.dto.ChildListResponse;
import com.callmebaby.child.dto.ChildPatchRequest;
import com.callmebaby.child.dto.ChildResponse;
import com.callmebaby.child.service.ChildService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.common.response.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@RequestMapping("/api/children")
public class ChildController {
    private final ChildService childService;

    public ChildController(ChildService childService) {
        this.childService = childService;
    }

    @GetMapping
    public ApiResponse<ChildListResponse> getChildren(Authentication authentication) {
        return ApiResponse.success(childService.getChildren(currentParentId(authentication)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<ChildResponse>> createChild(
            Authentication authentication,
            @Valid @RequestBody ChildCreateRequest request
    ) {
        ChildResponse response = childService.createChild(currentParentId(authentication), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success(response));
    }

    @GetMapping("/{childId}")
    public ApiResponse<ChildResponse> getChild(
            Authentication authentication,
            @PathVariable @Positive Integer childId
    ) {
        return ApiResponse.success(childService.getChild(currentParentId(authentication), childId));
    }

    @PatchMapping("/{childId}")
    public ApiResponse<ChildResponse> updateChild(
            Authentication authentication,
            @PathVariable @Positive Integer childId,
            @Valid @RequestBody ChildPatchRequest request
    ) {
        return ApiResponse.success(childService.updateChild(
                currentParentId(authentication),
                childId,
                request
        ));
    }

    @DeleteMapping("/{childId}")
    public ResponseEntity<Void> deleteChild(
            Authentication authentication,
            @PathVariable @Positive Integer childId
    ) {
        childService.deleteChild(currentParentId(authentication), childId);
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
