package com.callmebaby.auth.service;

import com.callmebaby.auth.config.JwtProperties;
import com.callmebaby.auth.dto.AccessTokenResponse;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;

@Service
public class JwtTokenService {
    private static final String PARENT_ID_CLAIM = "parentId";
    private static final String ROLE_CLAIM = "role";
    private static final String SESSION_ID_CLAIM = "sid";
    private static final String PARENT_ROLE = "PARENT";

    private final JwtEncoder jwtEncoder;
    private final JwtProperties properties;
    private final Clock clock;

    @Autowired
    public JwtTokenService(JwtEncoder jwtEncoder, JwtProperties properties) {
        this(jwtEncoder, properties, Clock.systemUTC());
    }

    JwtTokenService(JwtEncoder jwtEncoder, JwtProperties properties, Clock clock) {
        this.jwtEncoder = jwtEncoder;
        this.properties = properties;
        this.clock = clock;
    }

    public AccessTokenResponse issueAccessToken(Integer parentId) {
        return issueAccessToken(parentId, null);
    }

    public AccessTokenResponse issueAccessToken(Integer parentId, String sessionId) {
        if (parentId == null || parentId <= 0) {
            throw new IllegalArgumentException("Parent id must be positive");
        }

        Instant issuedAt = clock.instant();
        Instant expiresAt = issuedAt.plusSeconds(properties.accessTokenExpirationSeconds());
        String parentIdValue = parentId.toString();
        JwtClaimsSet.Builder claimsBuilder = JwtClaimsSet.builder()
                .issuer(properties.issuer())
                .subject(parentIdValue)
                .issuedAt(issuedAt)
                .expiresAt(expiresAt)
                .claim(PARENT_ID_CLAIM, parentIdValue)
                .claim(ROLE_CLAIM, PARENT_ROLE);
        if (sessionId != null && !sessionId.isBlank()) {
            claimsBuilder.claim(SESSION_ID_CLAIM, sessionId);
        }
        JwtClaimsSet claims = claimsBuilder.build();

        String token = jwtEncoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).build(),
                claims
        )).getTokenValue();

        return new AccessTokenResponse(token, properties.accessTokenExpirationSeconds());
    }
}
