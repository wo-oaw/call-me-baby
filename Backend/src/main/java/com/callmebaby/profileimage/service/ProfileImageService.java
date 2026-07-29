package com.callmebaby.profileimage.service;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.integration.s3.config.S3Properties;
import com.callmebaby.profileimage.dto.DefaultProfileImageListResponse;
import com.callmebaby.profileimage.dto.DefaultProfileImageResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

@Service
public class ProfileImageService {
    private final DefaultProfileImagePolicy defaultProfileImagePolicy;
    private final S3Properties s3Properties;
    private final S3Presigner s3Presigner;
    private final Clock clock;

    @Autowired
    public ProfileImageService(
            DefaultProfileImagePolicy defaultProfileImagePolicy,
            S3Properties s3Properties,
            S3Presigner s3Presigner
    ) {
        this(defaultProfileImagePolicy, s3Properties, s3Presigner, Clock.systemUTC());
    }

    ProfileImageService(
            DefaultProfileImagePolicy defaultProfileImagePolicy,
            S3Properties s3Properties,
            S3Presigner s3Presigner,
            Clock clock
    ) {
        this.defaultProfileImagePolicy = defaultProfileImagePolicy;
        this.s3Properties = s3Properties;
        this.s3Presigner = s3Presigner;
        this.clock = clock;
    }

    public DefaultProfileImageListResponse getDefaultProfileImages() {
        Instant expiresAt = clock.instant().plus(s3Properties.presignedGetTtl());
        List<DefaultProfileImageResponse> items = defaultProfileImagePolicy.defaultProfileImageKeys().stream()
                .map(profileImageKey -> new DefaultProfileImageResponse(
                        profileImageKey,
                        presignGetUrl(profileImageKey),
                        expiresAt
                ))
                .toList();

        return new DefaultProfileImageListResponse(items);
    }

    private String presignGetUrl(String profileImageKey) {
        try {
            GetObjectRequest getObjectRequest = GetObjectRequest.builder()
                    .bucket(s3Properties.bucketName())
                    .key(profileImageKey)
                    .build();
            GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
                    .signatureDuration(s3Properties.presignedGetTtl())
                    .getObjectRequest(getObjectRequest)
                    .build();

            return s3Presigner.presignGetObject(presignRequest).url().toString();
        } catch (SdkException exception) {
            throw new BusinessException(ErrorCode.INTERNAL_SERVER_ERROR, "Failed to presign default profile image URL");
        }
    }
}
