package com.callmebaby.integration.s3.config;

import java.time.Duration;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class S3PropertiesTest {

    @Test
    void exposesPresignedGetTtl() {
        S3Properties properties = new S3Properties(
                "callmebaby-diary-images-dev-069129260587-ap-northeast-2-an",
                "ap-northeast-2",
                300,
                300
        );

        assertThat(properties.presignedGetTtl()).isEqualTo(Duration.ofSeconds(300));
        assertThat(properties.presignedPutTtl()).isEqualTo(Duration.ofSeconds(300));
    }

    @Test
    void rejectsInvalidConfiguration() {
        assertThatThrownBy(() -> new S3Properties(" ", "ap-northeast-2", 300, 300))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("bucket");
        assertThatThrownBy(() -> new S3Properties("bucket", " ", 300, 300))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("region");
        assertThatThrownBy(() -> new S3Properties("bucket", "ap-northeast-2", 0, 300))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("GET expiration");
        assertThatThrownBy(() -> new S3Properties("bucket", "ap-northeast-2", 300, 0))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("PUT expiration");
    }
}
