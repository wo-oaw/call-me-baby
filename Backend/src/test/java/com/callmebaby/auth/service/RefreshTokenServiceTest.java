package com.callmebaby.auth.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.callmebaby.auth.dto.IssuedToken;
import com.callmebaby.auth.entity.RefreshToken;
import com.callmebaby.auth.repository.RefreshTokenRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@SpringBootTest
@ActiveProfiles("dev")
class RefreshTokenServiceTest {
    @Autowired
    private RefreshTokenService refreshTokenService;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private RefreshTokenRepository refreshTokenRepository;

    @MockitoBean
    private AuthSessionService authSessionService;

    @org.junit.jupiter.api.BeforeEach
    void allowActiveSessionInServiceTests() {
        when(authSessionService.isCurrent(anyInt(), anyString())).thenReturn(true);
    }

    @Test
    void rotatesTokenAndRejectsReuseByRevokingTheWholeFamily() {
        Parent parent = parentRepository.save(Parent.create("Refresh Test Parent"));
        IssuedToken first = refreshTokenService.issueFor(parent);

        IssuedToken second = refreshTokenService.rotate(first.refreshToken());

        RefreshToken firstRecord = refreshTokenRepository.findAll().stream()
                .filter(token -> token.getParent().getId().equals(parent.getId()))
                .filter(RefreshToken::isRevoked)
                .findFirst()
                .orElseThrow();
        assertThat(firstRecord.getReplacedByTokenHash()).isNotBlank();
        assertThat(second.refreshToken()).isNotEqualTo(first.refreshToken());

        BusinessException firstReuse = catchThrowableOfType(
                () -> refreshTokenService.rotate(first.refreshToken()),
                BusinessException.class
        );
        assertThat(firstReuse.errorCode()).isEqualTo(ErrorCode.REFRESH_TOKEN_REUSED);

        BusinessException secondReuse = catchThrowableOfType(
                () -> refreshTokenService.rotate(second.refreshToken()),
                BusinessException.class
        );
        assertThat(secondReuse.errorCode()).isEqualTo(ErrorCode.REFRESH_TOKEN_REUSED);
    }

    @Test
    void logoutRevokesOnlyThePresentedTokenAndIsIdempotent() {
        Parent parent = parentRepository.save(Parent.create("Logout Test Parent"));
        IssuedToken issued = refreshTokenService.issueFor(parent);

        refreshTokenService.logout(issued.refreshToken());
        refreshTokenService.logout(issued.refreshToken());

        BusinessException reuse = catchThrowableOfType(
                () -> refreshTokenService.rotate(issued.refreshToken()),
                BusinessException.class
        );
        assertThat(reuse.errorCode()).isEqualTo(ErrorCode.REFRESH_TOKEN_REUSED);
    }

    @Test
    void newLoginRevokesPreviousRefreshTokenAndLeavesOnlyOneActiveSession() {
        Parent parent = parentRepository.save(Parent.create("Single Session Parent"));

        IssuedToken first = refreshTokenService.issueForSingleSession(parent);
        IssuedToken second = refreshTokenService.issueForSingleSession(parent);

        long activeTokenCount = refreshTokenRepository.findAll().stream()
                .filter(token -> token.getParent().getId().equals(parent.getId()))
                .filter(token -> !token.isRevoked())
                .count();

        assertThat(activeTokenCount).isEqualTo(1);
        assertThat(catchThrowableOfType(
                () -> refreshTokenService.rotate(first.refreshToken()),
                BusinessException.class
        ).errorCode()).isEqualTo(ErrorCode.REFRESH_TOKEN_REUSED);
        assertThat(refreshTokenService.rotate(second.refreshToken()).refreshToken())
                .isNotBlank();
    }
}
