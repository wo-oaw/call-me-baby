package com.callmebaby.integration.livekit.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.livekit")
public record LiveKitProperties(
        String url,
        String apiUrl,
        String apiKey,
        String apiSecret,
        boolean verificationEnabled
) {
    public LiveKitProperties {
        url = url == null ? "" : url;
        apiUrl = apiUrl == null ? "" : apiUrl;
        apiKey = apiKey == null ? "" : apiKey;
        apiSecret = apiSecret == null ? "" : apiSecret;
    }
}
