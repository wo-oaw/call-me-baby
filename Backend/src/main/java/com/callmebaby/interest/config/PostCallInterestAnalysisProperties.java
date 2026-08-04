package com.callmebaby.interest.config;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** 통화 후 관심사 분석 임시 저장 설정 */
@ConfigurationProperties(prefix = "app.interest-analysis")
public record PostCallInterestAnalysisProperties(long expirationSeconds) {

    /** 설정값 검증 */
    public PostCallInterestAnalysisProperties {
        if (expirationSeconds <= 0) {
            throw new IllegalArgumentException("Interest analysis expiration must be positive");
        }
    }

    /** 분석 상태 만료 시간 */
    public Duration ttl() {
        return Duration.ofSeconds(expirationSeconds);
    }
}
