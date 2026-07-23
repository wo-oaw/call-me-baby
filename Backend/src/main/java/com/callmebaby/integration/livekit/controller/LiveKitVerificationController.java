package com.callmebaby.integration.livekit.controller;

import com.callmebaby.common.response.ApiResponse;
import com.callmebaby.integration.livekit.config.LiveKitProperties;
import com.callmebaby.integration.livekit.dto.LiveKitTestTokenResponse;
import com.callmebaby.integration.livekit.service.LiveKitTokenService;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Profile("dev")
@RestController
@RequestMapping("/api/livekit")
public class LiveKitVerificationController {
    private final LiveKitProperties properties;
    private final LiveKitTokenService tokenService;

    public LiveKitVerificationController(
            LiveKitProperties properties,
            LiveKitTokenService tokenService
    ) {
        this.properties = properties;
        this.tokenService = tokenService;
    }

    @GetMapping("/test-token")
    public ApiResponse<LiveKitTestTokenResponse> issueTestToken(
            @RequestParam(defaultValue = "call-room-test") String roomName,
            @RequestParam(defaultValue = "browser-test") String identity,
            @RequestParam(required = false) String name
    ) {
        String token = tokenService.issueParticipantToken(roomName, identity, name);
        return ApiResponse.success(new LiveKitTestTokenResponse(
                properties.url(),
                roomName,
                identity,
                token
        ));
    }
}
