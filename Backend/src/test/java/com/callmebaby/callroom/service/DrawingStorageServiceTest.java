package com.callmebaby.callroom.service;

import com.callmebaby.callroom.dto.DrawingUploadUrlRequest;
import com.callmebaby.callroom.dto.DrawingUploadUrlResponse;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.integration.s3.config.S3Properties;
import org.junit.jupiter.api.Test;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DrawingStorageServiceTest {
    private static final S3Properties S3_PROPERTIES = new S3Properties(
            "callmebaby-diary-images-dev-069129260587-ap-northeast-2-an",
            "ap-northeast-2",
            300,
            300
    );

    @Test
    void issuesPresignedPutUrlWithFinalDrawingObjectKey() {
        try (S3Presigner presigner = S3Presigner.builder()
                .region(Region.AP_NORTHEAST_2)
                .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("test", "test")))
                .build()) {
            DrawingStorageService service = new DrawingStorageService(
                    S3_PROPERTIES,
                    presigner,
                    () -> "fixed-uuid"
            );

            DrawingUploadUrlResponse response = service.issueUploadUrl(
                    1,
                    3,
                    15,
                    new DrawingUploadUrlRequest("drawing.png", "image/png", 1024L)
            );

            assertThat(response.objectKey())
                    .isEqualTo("drawings/final/parents/1/children/3/call-rooms/15/fixed-uuid.png");
            assertThat(response.method()).isEqualTo("PUT");
            assertThat(response.headers()).containsEntry("Content-Type", "image/png");
            assertThat(response.expiresIn()).isEqualTo(300);
            assertThat(response.uploadUrl())
                    .contains("callmebaby-diary-images-dev-069129260587-ap-northeast-2-an")
                    .contains("drawings/final/parents/1/children/3/call-rooms/15/fixed-uuid.png")
                    .contains("X-Amz-Expires=300");
        }
    }

    @Test
    void issuesJpegUploadUrlWithJpgExtension() {
        try (S3Presigner presigner = S3Presigner.builder()
                .region(Region.AP_NORTHEAST_2)
                .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("test", "test")))
                .build()) {
            DrawingStorageService service = new DrawingStorageService(
                    S3_PROPERTIES,
                    presigner,
                    () -> "fixed-uuid"
            );

            DrawingUploadUrlResponse response = service.issueUploadUrl(
                    1,
                    3,
                    15,
                    new DrawingUploadUrlRequest("drawing.jpeg", "image/jpeg", 1024L)
            );

            assertThat(response.objectKey()).endsWith("/fixed-uuid.jpg");
            assertThat(response.headers()).containsEntry("Content-Type", "image/jpeg");
        }
    }

    @Test
    void rejectsUnsupportedContentType() {
        DrawingStorageService service = new DrawingStorageService(
                S3_PROPERTIES,
                mock(S3Presigner.class),
                () -> "fixed-uuid"
        );

        assertThatThrownBy(() -> service.issueUploadUrl(
                1,
                3,
                15,
                new DrawingUploadUrlRequest("drawing.gif", "image/gif", 1024L)
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_REQUEST);
    }

    @Test
    void rejectsTooLargeContentLength() {
        DrawingStorageService service = new DrawingStorageService(
                S3_PROPERTIES,
                mock(S3Presigner.class),
                () -> "fixed-uuid"
        );

        assertThatThrownBy(() -> service.issueUploadUrl(
                1,
                3,
                15,
                new DrawingUploadUrlRequest("drawing.png", "image/png", 10L * 1024 * 1024 + 1)
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_REQUEST);
    }

    @Test
    void validatesFinalDrawingObjectKeyPolicy() {
        DrawingStorageService service = new DrawingStorageService(
                S3_PROPERTIES,
                mock(S3Presigner.class),
                () -> "fixed-uuid"
        );

        service.validateFinalDrawingObjectKey(
                1,
                3,
                15,
                "drawings/final/parents/1/children/3/call-rooms/15/"
                        + "550e8400-e29b-41d4-a716-446655440000.png",
                "image/png"
        );
    }

    @Test
    void rejectsForgedFinalDrawingObjectKey() {
        DrawingStorageService service = new DrawingStorageService(
                S3_PROPERTIES,
                mock(S3Presigner.class),
                () -> "fixed-uuid"
        );

        assertThatThrownBy(() -> service.validateFinalDrawingObjectKey(
                1,
                3,
                15,
                "drawings/final/parents/99/children/3/call-rooms/15/"
                        + "550e8400-e29b-41d4-a716-446655440000.png",
                "image/png"
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_REQUEST);
    }

    @Test
    void rejectsFinalDrawingObjectKeyWithInvalidUuidFileName() {
        DrawingStorageService service = new DrawingStorageService(
                S3_PROPERTIES,
                mock(S3Presigner.class),
                () -> "fixed-uuid"
        );

        assertThatThrownBy(() -> service.validateFinalDrawingObjectKey(
                1,
                3,
                15,
                "drawings/final/parents/1/children/3/call-rooms/15/not-a-uuid.png",
                "image/png"
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_REQUEST);
    }

    @Test
    void rejectsFinalDrawingObjectKeyWhenExtensionDoesNotMatchContentType() {
        DrawingStorageService service = new DrawingStorageService(
                S3_PROPERTIES,
                mock(S3Presigner.class),
                () -> "fixed-uuid"
        );

        assertThatThrownBy(() -> service.validateFinalDrawingObjectKey(
                1,
                3,
                15,
                "drawings/final/parents/1/children/3/call-rooms/15/"
                        + "550e8400-e29b-41d4-a716-446655440000.jpg",
                "image/png"
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_REQUEST);
    }

    @Test
    void issuesPresignedGetUrlForConfirmedDrawing() {
        try (S3Presigner presigner = S3Presigner.builder()
                .region(Region.AP_NORTHEAST_2)
                .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("test", "test")))
                .build()) {
            DrawingStorageService service = new DrawingStorageService(
                    S3_PROPERTIES,
                    presigner,
                    () -> "fixed-uuid"
            );

            String url = service.issueDownloadUrl(
                    "drawings/final/parents/1/children/3/call-rooms/15/"
                            + "550e8400-e29b-41d4-a716-446655440000.png"
            );

            assertThat(url)
                    .contains("callmebaby-diary-images-dev-069129260587-ap-northeast-2-an")
                    .contains("drawings/final/parents/1/children/3/call-rooms/15/"
                            + "550e8400-e29b-41d4-a716-446655440000.png")
                    .contains("X-Amz-Expires=300");
        }
    }

    @Test
    void wrapsPresignerFailureAsInternalServerError() {
        S3Presigner presigner = mock(S3Presigner.class);
        when(presigner.presignPutObject(any(PutObjectPresignRequest.class)))
                .thenThrow(SdkClientException.create("boom"));
        DrawingStorageService service = new DrawingStorageService(
                S3_PROPERTIES,
                presigner,
                () -> "fixed-uuid"
        );

        assertThatThrownBy(() -> service.issueUploadUrl(
                1,
                3,
                15,
                new DrawingUploadUrlRequest("drawing.png", "image/png", 1024L)
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INTERNAL_SERVER_ERROR);
    }

    @Test
    void wrapsDownloadPresignerFailureAsInternalServerError() {
        S3Presigner presigner = mock(S3Presigner.class);
        when(presigner.presignGetObject(any(GetObjectPresignRequest.class)))
                .thenThrow(SdkClientException.create("boom"));
        DrawingStorageService service = new DrawingStorageService(
                S3_PROPERTIES,
                presigner,
                () -> "fixed-uuid"
        );

        assertThatThrownBy(() -> service.issueDownloadUrl(
                "drawings/final/parents/1/children/3/call-rooms/15/"
                        + "550e8400-e29b-41d4-a716-446655440000.png"
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INTERNAL_SERVER_ERROR);
    }
}
