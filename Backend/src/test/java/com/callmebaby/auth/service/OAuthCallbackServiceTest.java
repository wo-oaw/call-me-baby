package com.callmebaby.auth.service;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;

import com.callmebaby.auth.config.OAuthProperties;
import com.callmebaby.auth.dto.IssuedToken;
import com.callmebaby.auth.dto.OAuthExchangeResult;
import com.callmebaby.auth.dto.OAuthLoginCodePayload;
import com.callmebaby.auth.dto.TokenResponse;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.social.dto.OAuthLoginResult;
import com.callmebaby.social.entity.OAuthProvider;
import com.callmebaby.social.service.OAuthUserInfoAdapterFactory;
import com.callmebaby.social.service.SocialAccountService;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.verify;

class OAuthCallbackServiceTest {

    @Test
    void createsOneSpaceDelimitedScopeParameterForGoogle() {
        ClientRegistration registration = ClientRegistration.withRegistrationId("google")
                .clientId("google-client-id")
                .clientSecret("google-client-secret")
                .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
                .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                .redirectUri("http://localhost:8080/api/auth/oauth/google/callback")
                .scope("openid", "profile", "email")
                .authorizationUri("https://accounts.google.com/o/oauth2/v2/auth")
                .tokenUri("https://oauth2.googleapis.com/token")
                .userInfoUri("https://openidconnect.googleapis.com/v1/userinfo")
                .userNameAttributeName("sub")
                .build();
        ClientRegistrationRepository repository = mock(ClientRegistrationRepository.class);
        OAuthTemporaryDataService temporaryDataService = mock(OAuthTemporaryDataService.class);
        OAuthCallbackService service = new OAuthCallbackService(
                repository,
                mock(OAuthUserInfoAdapterFactory.class),
                mock(SocialAccountService.class),
                temporaryDataService,
                new OAuthProperties("http://localhost:5173/oauth/callback", 300, 120, true),
                mock(RefreshTokenService.class)
        );
        org.mockito.Mockito.when(repository.findByRegistrationId("google")).thenReturn(registration);

        URI authorizationUri = service.start("google");
        List<String> scopeParameters = Arrays.stream(authorizationUri.getRawQuery().split("&"))
                .filter(parameter -> parameter.startsWith("scope="))
                .toList();
        assertThat(scopeParameters).hasSize(1);

        String scope = URLDecoder.decode(
                scopeParameters.getFirst().substring("scope=".length()),
                StandardCharsets.UTF_8
        );
        assertThat(scope.split(" "))
                .containsExactlyInAnyOrder("openid", "profile", "email");
        assertThat(authorizationUri.getQuery()).contains("prompt=login");
        verify(temporaryDataService).saveState(org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.any());
    }

    @Test
    void exchangeReturnsNewAccountMetadataAlongsideIssuedToken() {
        ClientRegistrationRepository repository = mock(ClientRegistrationRepository.class);
        OAuthTemporaryDataService temporaryDataService = mock(OAuthTemporaryDataService.class);
        SocialAccountService socialAccountService = mock(SocialAccountService.class);
        RefreshTokenService refreshTokenService = mock(RefreshTokenService.class);
        OAuthCallbackService service = new OAuthCallbackService(
                repository,
                mock(OAuthUserInfoAdapterFactory.class),
                socialAccountService,
                temporaryDataService,
                new OAuthProperties("http://localhost:5173/oauth/callback", 300, 120, true),
                refreshTokenService
        );

        OAuthLoginCodePayload payload = new OAuthLoginCodePayload(
                OAuthProvider.GOOGLE,
                "provider-user-1",
                "Parent",
                "parent@example.com",
                null
        );
        Parent parent = mock(Parent.class);
        when(parent.getId()).thenReturn(42);
        when(temporaryDataService.consumeLoginCode("login-code"))
                .thenReturn(payload);
        when(socialAccountService.loginOrSignupResult(payload.toUserInfo(), true))
                .thenReturn(new OAuthLoginResult(parent, OAuthProvider.GOOGLE, true));
        IssuedToken issuedToken = new IssuedToken(
                new TokenResponse("access-token", 900, 1209600),
                "refresh-token"
        );
        when(refreshTokenService.issueForSingleSession(parent)).thenReturn(issuedToken);

        OAuthExchangeResult result = service.exchange("login-code", true);

        assertThat(result.parentId()).isEqualTo(42);
        assertThat(result.isNewAccount()).isTrue();
        assertThat(result.issuedToken()).isSameAs(issuedToken);
    }

    @Test
    void addsNaverReauthenticationOnlyWhenWithdrawalRequiresIt() {
        ClientRegistration registration = ClientRegistration.withRegistrationId("naver")
                .clientId("naver-client-id")
                .clientSecret("naver-client-secret")
                .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_POST)
                .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                .redirectUri("http://localhost:8080/api/auth/oauth/naver/callback")
                .scope("name")
                .authorizationUri("https://nid.naver.com/oauth2.0/authorize")
                .tokenUri("https://nid.naver.com/oauth2.0/token")
                .userInfoUri("https://openapi.naver.com/v1/nid/me")
                .userNameAttributeName("response")
                .build();
        ClientRegistrationRepository repository = mock(ClientRegistrationRepository.class);
        OAuthTemporaryDataService temporaryDataService = mock(OAuthTemporaryDataService.class);
        OAuthCallbackService service = new OAuthCallbackService(
                repository,
                mock(OAuthUserInfoAdapterFactory.class),
                mock(SocialAccountService.class),
                temporaryDataService,
                new OAuthProperties("http://localhost:5173/oauth/callback", 300, 120, false),
                mock(RefreshTokenService.class)
        );
        when(repository.findByRegistrationId("naver")).thenReturn(registration);

        URI normalUri = service.start("naver");
        URI withdrawalUri = service.start("naver", true);

        assertThat(normalUri.getQuery()).doesNotContain("auth_type");
        assertThat(withdrawalUri.getQuery()).contains("auth_type=reauthenticate");
    }
}
