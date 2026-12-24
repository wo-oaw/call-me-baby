package com.callmebaby.callroom.controller;

import com.callmebaby.callroom.dto.CallInviteResponse;
import com.callmebaby.callroom.dto.CallRoomCreateRequest;
import com.callmebaby.callroom.dto.CallRoomCreateResponse;
import com.callmebaby.callroom.dto.CallRoomLiveKitTokenResponse;
import com.callmebaby.callroom.dto.CallRoomResponse;
import com.callmebaby.callroom.dto.CallRoomStatusResponse;
import com.callmebaby.callroom.dto.CanvasSnapshotRequest;
import com.callmebaby.callroom.dto.CanvasSnapshotResponse;
import com.callmebaby.callroom.dto.CanvasSnapshotSaveResponse;
import com.callmebaby.callroom.dto.ChildJoinResponse;
import com.callmebaby.callroom.dto.ConfirmDrawingRequest;
import com.callmebaby.callroom.dto.DrawingResponse;
import com.callmebaby.callroom.dto.DrawingUploadUrlRequest;
import com.callmebaby.callroom.dto.DrawingUploadUrlResponse;
import com.callmebaby.callroom.service.CallRoomService;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.common.response.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@RequestMapping("/api")
public class CallRoomController {
    private static final String GUEST_SESSION_TOKEN_HEADER = "X-Guest-Session-Token";

    private final CallRoomService callRoomService;

    public CallRoomController(CallRoomService callRoomService) {
        this.callRoomService = callRoomService;
    }

    @PostMapping("/call-rooms")
    public ResponseEntity<ApiResponse<CallRoomCreateResponse>> createCallRoom(
            Authentication authentication,
            @Valid @RequestBody CallRoomCreateRequest request
    ) {
        CallRoomCreateResponse response = callRoomService.createCallRoom(currentParentId(authentication), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success(response));
    }

    @PostMapping("/call-rooms/reconnect")
    public ResponseEntity<ApiResponse<CallRoomCreateResponse>> reconnectCallRoom(
            Authentication authentication,
            @Valid @RequestBody CallRoomCreateRequest request
    ) {
        CallRoomCreateResponse response = callRoomService.reconnectCallRoom(
                currentParentId(authentication),
                request.childId()
        );
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @PostMapping("/call-rooms/{callRoomId}/retry")
    public ResponseEntity<ApiResponse<CallRoomCreateResponse>> retryCallRoom(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId
    ) {
        CallRoomCreateResponse response = callRoomService.retryCallRoom(
                currentParentId(authentication),
                callRoomId
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success(response));
    }

    @GetMapping("/call-rooms/{callRoomId}")
    public ApiResponse<CallRoomResponse> getCallRoom(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId
    ) {
        return ApiResponse.success(callRoomService.getCallRoom(currentParentId(authentication), callRoomId));
    }

    @PostMapping("/call-rooms/{callRoomId}/livekit-token")
    public ApiResponse<CallRoomLiveKitTokenResponse> issueLiveKitToken(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId
    ) {
        return ApiResponse.success(callRoomService.issueLiveKitToken(
                currentParentId(authentication),
                callRoomId
        ));
    }

    @GetMapping("/call-invites/{inviteToken}")
    public ApiResponse<CallInviteResponse> validateInvite(@PathVariable String inviteToken) {
        return ApiResponse.success(callRoomService.validateInvite(inviteToken));
    }

    @PostMapping("/call-invites/{inviteToken}/join")
    public ApiResponse<ChildJoinResponse> joinCallRoom(@PathVariable String inviteToken) {
        return ApiResponse.success(callRoomService.joinCallRoom(inviteToken));
    }

    @PostMapping("/call-invites/guest-session/livekit-token")
    public ApiResponse<CallRoomLiveKitTokenResponse> issueGuestLiveKitToken(
            @RequestHeader(GUEST_SESSION_TOKEN_HEADER) String guestSessionToken
    ) {
        return ApiResponse.success(callRoomService.issueGuestLiveKitToken(guestSessionToken));
    }

    @PutMapping("/call-rooms/{callRoomId}/canvas-snapshot")
    public ApiResponse<CanvasSnapshotSaveResponse> saveCanvasSnapshot(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId,
            @Valid @RequestBody CanvasSnapshotRequest request
    ) {
        return ApiResponse.success(callRoomService.saveCanvasSnapshot(
                currentParentId(authentication),
                callRoomId,
                request
        ));
    }

    @GetMapping("/call-rooms/{callRoomId}/canvas-snapshot")
    public ApiResponse<CanvasSnapshotResponse> getCanvasSnapshot(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId
    ) {
        return ApiResponse.success(callRoomService.getCanvasSnapshot(
                currentParentId(authentication),
                callRoomId
        ).orElse(null));
    }

    @PostMapping("/call-rooms/{callRoomId}/drawing/upload-url")
    public ApiResponse<DrawingUploadUrlResponse> issueDrawingUploadUrl(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId,
            @Valid @RequestBody DrawingUploadUrlRequest request
    ) {
        return ApiResponse.success(callRoomService.issueDrawingUploadUrl(
                currentParentId(authentication),
                callRoomId,
                request
        ));
    }

    @PutMapping("/call-rooms/{callRoomId}/drawing")
    public ApiResponse<DrawingResponse> confirmDrawing(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId,
            @Valid @RequestBody ConfirmDrawingRequest request
    ) {
        return ApiResponse.success(callRoomService.confirmDrawing(
                currentParentId(authentication),
                callRoomId,
                request
        ));
    }

    @PostMapping("/call-rooms/{callRoomId}/cancel")
    public ApiResponse<CallRoomStatusResponse> cancelCallRoom(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId
    ) {
        return ApiResponse.success(callRoomService.cancelCallRoom(currentParentId(authentication), callRoomId));
    }

    @PostMapping("/call-rooms/{callRoomId}/end")
    public ApiResponse<CallRoomStatusResponse> endCallRoom(
            Authentication authentication,
            @PathVariable @Positive Integer callRoomId
    ) {
        return ApiResponse.success(callRoomService.endCallRoom(currentParentId(authentication), callRoomId));
    }

    private Integer currentParentId(Authentication authentication) {
        try {
            return Integer.valueOf(authentication.getName());
        } catch (NumberFormatException | NullPointerException exception) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
    }
}
