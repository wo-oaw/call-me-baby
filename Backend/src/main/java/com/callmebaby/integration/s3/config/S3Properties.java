package com.callmebaby.integration.s3.config;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.s3")
public record S3Properties(
        String bucketName,
        String region,
        long presignedGetExpirationSeconds,
        long presignedPutExpirationSeconds
) {
    public S3Properties {
        validateNonBlank("S3 bucket name", bucketName);
        validateNonBlank("S3 region", region);
        if (presignedGetExpirationSeconds <= 0) {
            throw new IllegalArgumentException("S3 presigned GET expiration must be positive");
        }
        if (presignedPutExpirationSeconds <= 0) {
            throw new IllegalArgumentException("S3 presigned PUT expiration must be positive");
        }
    }

    public Duration presignedGetTtl() {
        return Duration.ofSeconds(presignedGetExpirationSeconds);
    }

    public Duration presignedPutTtl() {
        return Duration.ofSeconds(presignedPutExpirationSeconds);
    }

    private static void validateNonBlank(String fieldName, String value) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(fieldName + " must not be blank");
        }
    }
}
