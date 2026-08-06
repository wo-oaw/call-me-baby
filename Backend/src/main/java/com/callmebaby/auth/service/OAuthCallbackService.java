package com.callmebaby.auth.service;

import com.callmebaby.auth.config.OAuthProperties;
import com.callmebaby.auth.dto.OAuthLoginCodePayload;
import com.callmebaby.auth.dto.OAuthExchangeResult;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.entity.OAuthProvider;
import com.callmebaby.social.service.OAuthUserInfoAdapterFactory;
import com.callmebaby.social.service.SocialAccountService;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;

@Service
public class OAuthCallbackService {
    private static final ParameterizedTypeReference<Map<String, Object>> MAP_TYPE =
            new ParameterizedTypeReference<>() {
            };
    private static final int RANDOM_VALUE_BYTES = 32;

    private final ClientRegistrationRepository clientRegistrationRepository;
    private final OAuthUserInfoAdapterFactory adapterFactory;
    private final SocialAccountService socialAccountService;
    private final OAuthTemporaryDataService temporaryDataService;
    private final OAuthProperties properties;
    private final RestClient restClient;
    private final SecureRandom secureRandom;
    private final RefreshTokenService refreshTokenService;

    public OAuthCallbackService(
            ClientRegistrationRepository clientRegistrationRepository,
            OAuthUserInfoAdapterFactory adapterFactory,
            SocialAccountService socialAccountService,
            OAuthTemporaryDataService temporaryDataService,
            OAuthProperties properties,
            RefreshTokenService refreshTokenService
    ) {
        this.clientRegistrationRepository = clientRegistrationRepository;
        this.adapterFactory = adapterFactory;
        this.socialAccountService = socialAccountService;
        this.temporaryDataService = temporaryDataService;
        this.properties = properties;
        this.refreshTokenService = refreshTokenService;
        this.restClient = RestClient.create();
        this.secureRandom = new SecureRandom();
    }

    public URI start(String registrationId) {
        return start(registrationId, properties.forceReauthentication());
    }

    public URI start(String registrationId, boolean forceReauthentication) {
        ClientRegistration registration = registration(registrationId);
        OAuthProvider provider = provider(registration.getRegistrationId());
        String state = randomValue();
        temporaryDataService.saveState(state, provider);

        UriComponentsBuilder builder = UriComponentsBuilder
                .fromUriString(registration.getProviderDetails().getAuthorizationUri())
                .queryParam("client_id", registration.getClientId())
                .queryParam("redirect_uri", registration.getRedirectUri())
                .queryParam("response_type", "code")
                .queryParam("state", state);
        if (!registration.getScopes().isEmpty()) {
            builder.queryParam("scope", String.join(" ", registration.getScopes()));
        }
        appendReauthenticationParameter(builder, provider, forceReauthentication);
        return builder.build().encode().toUri();
    }

    public URI handleCallback(String registrationId, String code, String state) {
        OAuthProvider expectedProvider = temporaryDataService.consumeState(state);
        ClientRegistration registration = registration(registrationId);
        if (expectedProvider != provider(registration.getRegistrationId())) {
            throw new BusinessException(ErrorCode.INVALID_OAUTH_STATE);
        }

        if (code == null || code.isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        try {
            String accessToken = exchangeCode(registration, code);
            Map<String, Object> attributes = requestUserInfo(registration, accessToken);
            OAuthUserInfo userInfo = adapterFactory.adapt(registration.getRegistrationId(), attributes);
            String loginCode = randomValue();
            temporaryDataService.saveLoginCode(loginCode, OAuthLoginCodePayload.from(userInfo));
            return frontendRedirect(loginCode);
        } catch (BusinessException exception) {
            throw exception;
        } catch (RestClientException | IllegalArgumentException exception) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }
    }

    public URI handleError(String registrationId, String state) {
        OAuthProvider expectedProvider = temporaryDataService.consumeState(state);
        if (expectedProvider != provider(registration(registrationId).getRegistrationId())) {
            throw new BusinessException(ErrorCode.INVALID_OAUTH_STATE);
        }
        return errorRedirect();
    }

    public URI errorRedirect() {
        return UriComponentsBuilder.fromUriString(properties.frontendCallbackUri())
                .queryParam("error", ErrorCode.SOCIAL_LOGIN_FAILED.code())
                .build()
                .encode()
                .toUri();
    }

    public OAuthExchangeResult exchange(String loginCode, boolean termsAgreed) {
        OAuthLoginCodePayload payload = temporaryDataService.consumeLoginCode(loginCode);
        var loginResult = socialAccountService.loginOrSignupResult(payload.toUserInfo(), termsAgreed);
        return new OAuthExchangeResult(
                refreshTokenService.issueForSingleSession(loginResult.parent()),
                loginResult.parent().getId(),
                loginResult.created()
        );
    }

    private void appendReauthenticationParameter(
            UriComponentsBuilder builder,
            OAuthProvider provider,
            boolean forceReauthentication
    ) {
        if (!forceReauthentication) {
            return;
        }

        if (provider == OAuthProvider.NAVER) {
            builder.queryParam("auth_type", "reauthenticate");
        } else if (provider == OAuthProvider.GOOGLE || provider == OAuthProvider.KAKAO) {
            builder.queryParam("prompt", "login");
        }
    }

    private ClientRegistration registration(String registrationId) {
        if (registrationId == null || registrationId.isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        ClientRegistration registration = clientRegistrationRepository.findByRegistrationId(
                registrationId.trim().toLowerCase(Locale.ROOT)
        );
        if (registration == null) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }
        return registration;
    }

    private OAuthProvider provider(String registrationId) {
        try {
            return OAuthProvider.valueOf(registrationId.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }
    }

    private URI frontendRedirect(String loginCode) {
        return UriComponentsBuilder.fromUriString(properties.frontendCallbackUri())
                .queryParam("loginCode", loginCode)
                .build()
                .encode()
                .toUri();
    }

    private String exchangeCode(ClientRegistration registration, String code) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "authorization_code");
        form.add("code", code);
        form.add("redirect_uri", registration.getRedirectUri());

        RestClient.RequestHeadersSpec<?> request = restClient.post()
                .uri(registration.getProviderDetails().getTokenUri())
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .headers(headers -> applyClientAuthentication(headers, registration, form))
                .body(form);

        Map<String, Object> response = request.retrieve().body(MAP_TYPE);
        if (response == null) {
            throw new IllegalArgumentException("OAuth token response is empty");
        }
        return requiredString(response.get("access_token"));
    }

    private Map<String, Object> requestUserInfo(ClientRegistration registration, String accessToken) {
        String userInfoUri = registration.getProviderDetails().getUserInfoEndpoint().getUri();
        if (userInfoUri == null || userInfoUri.isBlank()) {
            throw new IllegalArgumentException("OAuth user info URI is missing");
        }

        Map<String, Object> response = restClient.get()
                .uri(userInfoUri)
                .headers(headers -> headers.setBearerAuth(accessToken))
                .retrieve()
                .body(MAP_TYPE);
        if (response == null) {
            throw new IllegalArgumentException("OAuth user info response is empty");
        }
        return response;
    }

    private void applyClientAuthentication(
            org.springframework.http.HttpHeaders headers,
            ClientRegistration registration,
            MultiValueMap<String, String> form
    ) {
        if (ClientAuthenticationMethod.CLIENT_SECRET_BASIC.equals(registration.getClientAuthenticationMethod())) {
            headers.setBasicAuth(registration.getClientId(), registration.getClientSecret());
            return;
        }
        if (ClientAuthenticationMethod.CLIENT_SECRET_POST.equals(registration.getClientAuthenticationMethod())) {
            form.add("client_id", registration.getClientId());
            form.add("client_secret", registration.getClientSecret());
            return;
        }
        throw new IllegalArgumentException("Unsupported OAuth client authentication method");
    }

    private String requiredString(Object value) {
        if (value == null || value.toString().isBlank()) {
            throw new IllegalArgumentException("Required OAuth response value is missing");
        }
        return value.toString();
    }

    private String randomValue() {
        byte[] bytes = new byte[RANDOM_VALUE_BYTES];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

}
