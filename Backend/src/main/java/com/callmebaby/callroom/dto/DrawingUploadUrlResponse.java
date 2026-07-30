package com.callmebaby.callroom.dto;

import java.util.Map;

public record DrawingUploadUrlResponse(
        String uploadUrl,
        String objectKey,
        String method,
        Map<String, String> headers,
        long expiresIn
) {
}
