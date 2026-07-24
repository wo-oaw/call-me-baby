package com.callmebaby.social.service;

import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.entity.OAuthProvider;
import org.springframework.stereotype.Component;

import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Component
public class OAuthUserInfoAdapterFactory {
    private final Map<OAuthProvider, OAuthUserInfoAdapter> adapters;

    public OAuthUserInfoAdapterFactory(List<OAuthUserInfoAdapter> adapters) {
        this.adapters = new EnumMap<>(OAuthProvider.class);
        adapters.forEach(adapter -> {
            OAuthUserInfoAdapter previous = this.adapters.put(adapter.provider(), adapter);
            if (previous != null) {
                throw new IllegalStateException("Duplicate OAuth adapter for " + adapter.provider());
            }
        });
    }

    public OAuthUserInfo adapt(OAuthProvider provider, Map<String, Object> attributes) {
        OAuthUserInfoAdapter adapter = adapters.get(provider);
        if (adapter == null) {
            throw new IllegalArgumentException("Unsupported OAuth provider: " + provider);
        }
        return adapter.adapt(attributes);
    }

    public OAuthUserInfo adapt(String registrationId, Map<String, Object> attributes) {
        if (registrationId == null || registrationId.isBlank()) {
            throw new IllegalArgumentException("OAuth registration id is missing");
        }

        OAuthProvider provider;
        try {
            provider = OAuthProvider.valueOf(registrationId.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            throw new IllegalArgumentException("Unsupported OAuth provider: " + registrationId, exception);
        }
        return adapt(provider, attributes);
    }
}
