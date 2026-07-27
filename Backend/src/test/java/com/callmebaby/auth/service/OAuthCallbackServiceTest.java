package com.callmebaby.auth.service;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;

import com.callmebaby.auth.config.OAuthProperties;
import com.callmebaby.social.service.OAuthUserInfoAdapterFactory;
import com.callmebaby.social.service.SocialAccountService;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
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
                new OAuthProperties("http://localhost:5173/oauth/callback", 300, 120),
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
        verify(temporaryDataService).saveState(org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.any());
    }
}
