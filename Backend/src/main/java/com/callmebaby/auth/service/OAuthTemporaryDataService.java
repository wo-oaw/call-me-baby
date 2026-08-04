package com.callmebaby.auth.service;

import com.callmebaby.auth.config.OAuthProperties;
import com.callmebaby.auth.dto.OAuthLoginCodePayload;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.social.entity.OAuthProvider;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.util.Locale;

@Service
public class OAuthTemporaryDataService {
    private static final String STATE_PREFIX = "oauth:state:";
    private static final String LOGIN_CODE_PREFIX = "oauth:login-code:";

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;
    private final OAuthProperties properties;

    public OAuthTemporaryDataService(
            StringRedisTemplate redisTemplate,
            ObjectMapper objectMapper,
            OAuthProperties properties
    ) {
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
        this.properties = properties;
    }

    public void saveState(String state, OAuthProvider provider) {
        redisTemplate.opsForValue().set(
                STATE_PREFIX + state,
                provider.name(),
                Duration.ofSeconds(properties.stateExpirationSeconds())
        );
    }

    public OAuthProvider consumeState(String state) {
        if (state == null || state.isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_OAUTH_STATE);
        }

        String providerName = redisTemplate.opsForValue().getAndDelete(STATE_PREFIX + state);
        if (providerName == null) {
            throw new BusinessException(ErrorCode.INVALID_OAUTH_STATE);
        }

        try {
            return OAuthProvider.valueOf(providerName.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(ErrorCode.INVALID_OAUTH_STATE);
        }
    }

    public void saveLoginCode(String loginCode, OAuthLoginCodePayload payload) {
        try {
            redisTemplate.opsForValue().set(
                    LOGIN_CODE_PREFIX + loginCode,
                    objectMapper.writeValueAsString(payload),
                    Duration.ofSeconds(properties.loginCodeExpirationSeconds())
            );
        } catch (RuntimeException exception) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }
    }

    public OAuthLoginCodePayload consumeLoginCode(String loginCode) {
        if (loginCode == null || loginCode.isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_OAUTH_LOGIN_CODE);
        }

        String payloadJson = redisTemplate.opsForValue().getAndDelete(LOGIN_CODE_PREFIX + loginCode);
        if (payloadJson == null) {
            throw new BusinessException(ErrorCode.INVALID_OAUTH_LOGIN_CODE);
        }

        try {
            return objectMapper.readValue(payloadJson, OAuthLoginCodePayload.class);
        } catch (RuntimeException exception) {
            throw new BusinessException(ErrorCode.INVALID_OAUTH_LOGIN_CODE);
        }
    }
}
