package com.callmebaby.callroom.service;

import java.util.Map;
import java.util.UUID;

import com.callmebaby.callroom.dto.DrawingUploadUrlRequest;
import com.callmebaby.callroom.dto.DrawingUploadUrlResponse;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.integration.s3.config.S3Properties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

@Service
public class DrawingStorageService {
    static final long MAX_DRAWING_CONTENT_LENGTH = 10L * 1024 * 1024;
    private static final String PNG_CONTENT_TYPE = "image/png";
    private static final String JPEG_CONTENT_TYPE = "image/jpeg";
    private static final String PUT_METHOD = "PUT";

    private final S3Properties s3Properties;
    private final S3Presigner s3Presigner;
    private final UuidGenerator uuidGenerator;

    @Autowired
    public DrawingStorageService(S3Properties s3Properties, S3Presigner s3Presigner) {
        this(s3Properties, s3Presigner, () -> UUID.randomUUID().toString());
    }

    DrawingStorageService(
            S3Properties s3Properties,
            S3Presigner s3Presigner,
            UuidGenerator uuidGenerator
    ) {
        this.s3Properties = s3Properties;
        this.s3Presigner = s3Presigner;
        this.uuidGenerator = uuidGenerator;
    }

    public DrawingUploadUrlResponse issueUploadUrl(
            Integer parentId,
            Integer childId,
            Integer callRoomId,
            DrawingUploadUrlRequest request
    ) {
        String contentType = requireSupportedContentType(request.contentType());
        validateContentLength(request.contentLength());
        String objectKey = createObjectKey(parentId, childId, callRoomId, contentType);

        try {
            PutObjectRequest putObjectRequest = PutObjectRequest.builder()
                    .bucket(s3Properties.bucketName())
                    .key(objectKey)
                    .contentType(contentType)
                    .build();
            PutObjectPresignRequest presignRequest = PutObjectPresignRequest.builder()
                    .signatureDuration(s3Properties.presignedPutTtl())
                    .putObjectRequest(putObjectRequest)
                    .build();

            return new DrawingUploadUrlResponse(
                    s3Presigner.presignPutObject(presignRequest).url().toString(),
                    objectKey,
                    PUT_METHOD,
                    Map.of("Content-Type", contentType),
                    s3Properties.presignedPutTtl().toSeconds()
            );
        } catch (SdkException exception) {
            throw new BusinessException(ErrorCode.INTERNAL_SERVER_ERROR, "Failed to presign drawing upload URL");
        }
    }

    public void validateFinalDrawingObjectKey(
            Integer parentId,
            Integer childId,
            Integer callRoomId,
            String objectKey,
            String contentType
    ) {
        String supportedContentType = requireSupportedContentType(contentType);
        if (objectKey == null || objectKey.isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        String prefix = createObjectKeyPrefix(parentId, childId, callRoomId);
        String extension = extension(supportedContentType);
        if (!objectKey.startsWith(prefix) || !objectKey.endsWith(extension)) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        String fileName = objectKey.substring(prefix.length(), objectKey.length() - extension.length());
        if (!isValidUuidFileName(fileName)) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }
    }

    public String issueDownloadUrl(String objectKey) {
        try {
            GetObjectRequest getObjectRequest = GetObjectRequest.builder()
                    .bucket(s3Properties.bucketName())
                    .key(objectKey)
                    .build();
            GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
                    .signatureDuration(s3Properties.presignedGetTtl())
                    .getObjectRequest(getObjectRequest)
                    .build();

            return s3Presigner.presignGetObject(presignRequest).url().toString();
        } catch (SdkException exception) {
            throw new BusinessException(ErrorCode.INTERNAL_SERVER_ERROR, "Failed to presign drawing download URL");
        }
    }

    private String createObjectKey(Integer parentId, Integer childId, Integer callRoomId, String contentType) {
        return createObjectKeyPrefix(parentId, childId, callRoomId)
                + uuidGenerator.generate()
                + extension(contentType);
    }

    private String createObjectKeyPrefix(Integer parentId, Integer childId, Integer callRoomId) {
        return "drawings/final/parents/%d/children/%d/call-rooms/%d/".formatted(
                parentId,
                childId,
                callRoomId
        );
    }

    private String requireSupportedContentType(String contentType) {
        if (PNG_CONTENT_TYPE.equals(contentType) || JPEG_CONTENT_TYPE.equals(contentType)) {
            return contentType;
        }
        throw new BusinessException(ErrorCode.INVALID_REQUEST);
    }

    private void validateContentLength(Long contentLength) {
        if (contentLength == null || contentLength <= 0 || contentLength > MAX_DRAWING_CONTENT_LENGTH) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }
    }

    private String extension(String contentType) {
        if (PNG_CONTENT_TYPE.equals(contentType)) {
            return ".png";
        }
        return ".jpg";
    }

    private boolean isValidUuidFileName(String fileName) {
        try {
            UUID.fromString(fileName);
            return true;
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    interface UuidGenerator {
        String generate();
    }
}
