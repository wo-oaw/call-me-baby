package com.callmebaby.auth.service;

import com.callmebaby.auth.config.JwtConfig;
import com.callmebaby.auth.config.JwtProperties;
import com.callmebaby.auth.dto.AccessTokenResponse;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

class JwtTokenServiceTest {
    private static final Instant ISSUED_AT = Instant.parse("2030-07-24T00:00:00Z");
    private static final JwtProperties PROPERTIES = new JwtProperties(
            "callmebaby-test-jwt-secret-with-at-least-32-characters",
            "callmebaby-test",
            900
    );

    private final JwtConfig jwtConfig = new JwtConfig();
    private final JwtEncoder jwtEncoder = jwtConfig.jwtEncoder(jwtConfig.jwtSecretKey(PROPERTIES));
    private final JwtDecoder jwtDecoder = jwtConfig.jwtDecoder(jwtConfig.jwtSecretKey(PROPERTIES), PROPERTIES);
    private final JwtTokenService tokenService = new JwtTokenService(
            jwtEncoder,
            PROPERTIES,
            Clock.fixed(ISSUED_AT, ZoneOffset.UTC)
    );

    @Test
    void issuesAccessTokenWithParentClaimsAndExpiration() {
        AccessTokenResponse response = tokenService.issueAccessToken(42);

        Jwt jwt = jwtDecoder.decode(response.accessToken());

        assertNotNull(response.accessToken());
        assertEquals(900, response.accessTokenExpiresIn());
        assertEquals("42", jwt.getSubject());
        assertEquals("42", jwt.getClaimAsString("parentId"));
        assertEquals("PARENT", jwt.getClaimAsString("role"));
        assertEquals("callmebaby-test", jwt.getClaimAsString("iss"));
        assertEquals(ISSUED_AT, jwt.getIssuedAt());
        assertEquals(ISSUED_AT.plusSeconds(900), jwt.getExpiresAt());
    }
}
