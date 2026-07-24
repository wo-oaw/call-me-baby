package com.callmebaby.auth.service;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.social.dto.OAuthAccountUpsertResult;
import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.service.OAuthUserInfoAdapterFactory;
import com.callmebaby.social.service.SocialAccountService;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.Locale;
import java.util.Map;

@Service
public class OAuthCallbackService {
    private static final ParameterizedTypeReference<Map<String, Object>> MAP_TYPE =
            new ParameterizedTypeReference<>() {
            };

    private final ClientRegistrationRepository clientRegistrationRepository;
    private final OAuthUserInfoAdapterFactory adapterFactory;
    private final SocialAccountService socialAccountService;
    private final RestClient restClient;

    public OAuthCallbackService(
            ClientRegistrationRepository clientRegistrationRepository,
            OAuthUserInfoAdapterFactory adapterFactory,
            SocialAccountService socialAccountService
    ) {
        this.clientRegistrationRepository = clientRegistrationRepository;
        this.adapterFactory = adapterFactory;
        this.socialAccountService = socialAccountService;
        this.restClient = RestClient.create();
    }

    public OAuthAccountUpsertResult handle(String registrationId, String code) {
        if (registrationId == null || registrationId.isBlank() || code == null || code.isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        ClientRegistration registration = clientRegistrationRepository
                .findByRegistrationId(registrationId.trim().toLowerCase(Locale.ROOT));
        if (registration == null) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }

        try {
            String accessToken = exchangeCode(registration, code);
            Map<String, Object> attributes = requestUserInfo(registration, accessToken);
            OAuthUserInfo userInfo = adapterFactory.adapt(registration.getRegistrationId(), attributes);
            return socialAccountService.upsert(userInfo);
        } catch (BusinessException exception) {
            throw exception;
        } catch (RestClientException | IllegalArgumentException exception) {
            throw new BusinessException(ErrorCode.SOCIAL_LOGIN_FAILED);
        }
    }

    private String exchangeCode(ClientRegistration registration, String code) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "authorization_code");
        form.add("code", code);
        form.add("redirect_uri", registration.getRedirectUri());

        RestClient.RequestHeadersSpec<?> request = restClient.post()
                .uri(registration.getProviderDetails().getTokenUri())
                .contentType(org.springframework.http.MediaType.APPLICATION_FORM_URLENCODED)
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
}
