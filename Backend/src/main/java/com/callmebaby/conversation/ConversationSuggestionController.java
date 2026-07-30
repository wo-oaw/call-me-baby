package com.callmebaby.conversation;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.common.response.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 부모용 대화 제안 조회와 선택 API */
@Validated
@RestController
@RequestMapping("/api/call-rooms/{callRoomId}")
public class ConversationSuggestionController {
    private final ConversationSuggestionService service;

    public ConversationSuggestionController(ConversationSuggestionService service) {
        this.service = service;
    }

    @GetMapping("/conversation-suggestions")
    public ApiResponse<ConversationSuggestionService.SuggestionListResponse> getAvailable(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId
    ) {
        return ApiResponse.success(service.getAvailable(currentParentId(authentication), callRoomId));
    }

    @GetMapping("/used-suggestions")
    public ApiResponse<ConversationSuggestionService.SuggestionListResponse> getUsed(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId
    ) {
        return ApiResponse.success(service.getUsed(currentParentId(authentication), callRoomId));
    }

    @PatchMapping("/conversation-suggestions/{suggestionId}")
    public ApiResponse<ConversationSuggestionService.SuggestionResponse> updateStatus(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId,
            @PathVariable @Size(min = 1, max = 100) String suggestionId,
            @Valid @RequestBody SuggestionStatusRequest request
    ) {
        return ApiResponse.success(service.updateStatus(
                currentParentId(authentication),
                callRoomId,
                suggestionId,
                request.status()
        ));
    }

    private Integer currentParentId(Authentication authentication) {
        try {
            return Integer.valueOf(authentication.getName());
        } catch (NumberFormatException | NullPointerException exception) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
    }

    public record SuggestionStatusRequest(
            @NotNull ConversationSuggestionService.SuggestionStatus status
    ) {
    }
}
