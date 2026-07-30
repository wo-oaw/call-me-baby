package com.callmebaby.profileimage.service;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.integration.s3.config.S3Properties;
import com.callmebaby.profileimage.dto.DefaultProfileImageListResponse;
import org.junit.jupiter.api.Test;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ProfileImageServiceTest {
    private static final Instant NOW = Instant.parse("2026-07-29T00:00:00Z");
    private static final S3Properties S3_PROPERTIES = new S3Properties(
            "callmebaby-diary-images-dev-069129260587-ap-northeast-2-an",
            "ap-northeast-2",
            300,
            300
    );

    @Test
    void getsDefaultProfileImagesWithPresignedUrls() {
        try (S3Presigner presigner = S3Presigner.builder()
                .region(Region.AP_NORTHEAST_2)
                .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("test", "test")))
                .build()) {
            ProfileImageService service = new ProfileImageService(
                    new DefaultProfileImagePolicy(),
                    S3_PROPERTIES,
                    presigner,
                    Clock.fixed(NOW, ZoneOffset.UTC)
            );

            DefaultProfileImageListResponse response = service.getDefaultProfileImages();

            assertThat(response.items()).hasSize(9);
            assertThat(response.items().getFirst().profileImageKey())
                    .isEqualTo("profiles/default/profile-image-01.png");
            assertThat(response.items().getFirst().profileImageUrl())
                    .contains("callmebaby-diary-images-dev-069129260587-ap-northeast-2-an")
                    .contains("profiles/default/profile-image-01.png")
                    .contains("X-Amz-Expires=300");
            assertThat(response.items().getFirst().expiresAt()).isEqualTo(NOW.plusSeconds(300));
        }
    }

    @Test
    void wrapsPresignerFailureAsInternalServerError() {
        S3Presigner presigner = mock(S3Presigner.class);
        when(presigner.presignGetObject(any(GetObjectPresignRequest.class)))
                .thenThrow(SdkClientException.create("boom"));
        ProfileImageService service = new ProfileImageService(
                new DefaultProfileImagePolicy(),
                S3_PROPERTIES,
                presigner,
                Clock.fixed(NOW, ZoneOffset.UTC)
        );

        assertThatThrownBy(service::getDefaultProfileImages)
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INTERNAL_SERVER_ERROR);
    }
}
