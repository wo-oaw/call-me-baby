package com.callmebaby.auth.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

import com.callmebaby.auth.config.RefreshTokenProperties;
import com.callmebaby.auth.dto.AccessTokenResponse;
import com.callmebaby.auth.dto.IssuedToken;
import com.callmebaby.auth.dto.TokenResponse;
import com.callmebaby.auth.entity.RefreshToken;
import com.callmebaby.auth.repository.RefreshTokenRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RefreshTokenService {
    private static final int RANDOM_TOKEN_BYTES = 32;

    private final RefreshTokenRepository refreshTokenRepository;
    private final ParentRepository parentRepository;
    private final JwtTokenService jwtTokenService;
    private final AuthSessionService authSessionService;
    private final RefreshTokenProperties properties;
    private final SecureRandom secureRandom;
    private final Clock clock;

    @Autowired
    public RefreshTokenService(
            RefreshTokenRepository refreshTokenRepository,
            ParentRepository parentRepository,
            JwtTokenService jwtTokenService,
            RefreshTokenProperties properties,
            AuthSessionService authSessionService
    ) {
        this(
                refreshTokenRepository,
                parentRepository,
                jwtTokenService,
                properties,
                authSessionService,
                new SecureRandom(),
                Clock.systemUTC()
        );
    }

    RefreshTokenService(
            RefreshTokenRepository refreshTokenRepository,
            ParentRepository parentRepository,
            JwtTokenService jwtTokenService,
            RefreshTokenProperties properties,
            AuthSessionService authSessionService,
            SecureRandom secureRandom,
            Clock clock
    ) {
        this.refreshTokenRepository = refreshTokenRepository;
        this.parentRepository = parentRepository;
        this.jwtTokenService = jwtTokenService;
        this.properties = properties;
        this.authSessionService = authSessionService;
        this.secureRandom = secureRandom;
        this.clock = clock;
    }

    @Transactional
    public IssuedToken issueFor(Parent parent) {
        if (parent == null || parent.getId() == null) {
            throw new IllegalArgumentException("A persisted parent is required");
        }

        String rawToken = generateRawToken();
        String tokenFamily = UUID.randomUUID().toString();
        refreshTokenRepository.save(RefreshToken.create(
                parent,
                hash(rawToken),
                expiresAt(),
                tokenFamily
        ));
        authSessionService.activate(parent.getId(), tokenFamily, properties.expirationSeconds());
        return issuedToken(parent, rawToken, tokenFamily);
    }

    /**
     * Issues the only active refresh-token session for a parent.
     *
     * A parent row lock serializes concurrent OAuth exchanges for the same
     * account, so two simultaneous logins cannot both leave an active token.
     */
    @Transactional
    public IssuedToken issueForSingleSession(Parent parent) {
        if (parent == null || parent.getId() == null) {
            throw new IllegalArgumentException("A persisted parent is required");
        }

        Parent lockedParent = parentRepository.findByIdForUpdate(parent.getId())
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        revokeAllForParent(lockedParent.getId());
        return issueFor(lockedParent);
    }

    @Transactional(noRollbackFor = BusinessException.class)
    public IssuedToken rotate(String rawToken) {
        String tokenHash = hashRequired(rawToken);
        RefreshToken current = refreshTokenRepository.findByTokenHashForUpdate(tokenHash)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_REFRESH_TOKEN));
        Instant now = clock.instant();

        if (current.isRevoked()) {
            revokeFamily(current.getTokenFamily(), now);
            throw new BusinessException(ErrorCode.REFRESH_TOKEN_REUSED);
        }
        if (current.isExpired(now)) {
            throw new BusinessException(ErrorCode.INVALID_REFRESH_TOKEN);
        }
        if (!authSessionService.isCurrent(current.getParent().getId(), current.getTokenFamily())) {
            current.revoke(now, null);
            throw new BusinessException(ErrorCode.INVALID_REFRESH_TOKEN);
        }

        String nextRawToken = generateRawToken();
        String nextHash = hash(nextRawToken);
        current.revoke(now, nextHash);
        refreshTokenRepository.save(current);
        refreshTokenRepository.save(RefreshToken.create(
                current.getParent(),
                nextHash,
                now.plusSeconds(properties.expirationSeconds()),
                current.getTokenFamily()
        ));
        authSessionService.activate(
                current.getParent().getId(),
                current.getTokenFamily(),
                properties.expirationSeconds()
        );
        return issuedToken(current.getParent(), nextRawToken, current.getTokenFamily());
    }

    @Transactional
    public void logout(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            return;
        }

        refreshTokenRepository.findByTokenHashForUpdate(hash(rawToken))
                .ifPresent(token -> {
                    token.revoke(clock.instant(), null);
                    authSessionService.revokeIfCurrent(
                            token.getParent().getId(),
                            token.getTokenFamily()
                    );
                });
    }

    @Transactional
    public void revokeAllForParent(Integer parentId) {
        Instant now = clock.instant();
        refreshTokenRepository.findAllByParent_IdAndRevokedAtIsNull(parentId)
                .forEach(token -> token.revoke(now, null));
        authSessionService.revoke(parentId);
    }

    private void revokeFamily(String tokenFamily, Instant revokedAt) {
        refreshTokenRepository.findAllByTokenFamilyAndRevokedAtIsNull(tokenFamily)
                .forEach(token -> token.revoke(revokedAt, null));
    }

    private IssuedToken issuedToken(Parent parent, String rawRefreshToken, String sessionId) {
        AccessTokenResponse accessToken = jwtTokenService.issueAccessToken(parent.getId(), sessionId);
        return new IssuedToken(
                new TokenResponse(
                        accessToken.accessToken(),
                        accessToken.accessTokenExpiresIn(),
                        properties.expirationSeconds()
                ),
                rawRefreshToken
        );
    }

    private Instant expiresAt() {
        return clock.instant().plusSeconds(properties.expirationSeconds());
    }

    private String generateRawToken() {
        byte[] bytes = new byte[RANDOM_TOKEN_BYTES];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String hashRequired(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_REFRESH_TOKEN);
        }
        return hash(rawToken);
    }

    private String hash(String rawToken) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is not available", exception);
        }
    }
}
