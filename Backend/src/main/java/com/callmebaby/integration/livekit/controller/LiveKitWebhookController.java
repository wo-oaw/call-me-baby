package com.callmebaby.integration.livekit.controller;

import com.callmebaby.integration.livekit.service.LiveKitWebhookService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/webhooks")
public class LiveKitWebhookController {
    private final LiveKitWebhookService webhookService;

    public LiveKitWebhookController(LiveKitWebhookService webhookService) {
        this.webhookService = webhookService;
    }

    @PostMapping("/livekit")
    public ResponseEntity<Void> receive(
            @RequestBody String body,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization
    ) {
        webhookService.receive(body, authorization);
        return ResponseEntity.noContent().build();
    }
}
