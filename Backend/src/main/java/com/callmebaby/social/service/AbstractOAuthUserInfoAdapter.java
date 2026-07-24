package com.callmebaby.social.service;

import com.callmebaby.social.dto.OAuthUserInfo;
import com.callmebaby.social.entity.OAuthProvider;

import java.util.LinkedHashMap;
import java.util.Map;

abstract class AbstractOAuthUserInfoAdapter implements OAuthUserInfoAdapter {

    protected OAuthUserInfo userInfo(
            OAuthProvider provider,
            Object providerUserId,
            Object name,
            Object email,
            Object profileImageUrl
    ) {
        return new OAuthUserInfo(
                provider,
                requiredString(providerUserId, "provider user id"),
                optionalString(name),
                optionalString(email),
                optionalString(profileImageUrl)
        );
    }

    protected Map<String, Object> nestedAttributes(Map<String, Object> attributes, String key) {
        Object value = attributes.get(key);
        if (value == null) {
            return Map.of();
        }
        if (!(value instanceof Map<?, ?> nested)) {
            throw new IllegalArgumentException("OAuth attribute '" + key + "' must be an object");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        nested.forEach((nestedKey, nestedValue) -> {
            if (!(nestedKey instanceof String stringKey)) {
                throw new IllegalArgumentException("OAuth attribute '" + key + "' contains an invalid key");
            }
            result.put(stringKey, nestedValue);
        });
        return result;
    }

    protected String optionalString(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof String stringValue) {
            String trimmedValue = stringValue.trim();
            return trimmedValue.isEmpty() ? null : trimmedValue;
        }
        if (value instanceof Number || value instanceof Boolean) {
            return value.toString();
        }
        throw new IllegalArgumentException("OAuth attribute must be a string-compatible value");
    }

    private String requiredString(Object value, String fieldName) {
        String stringValue = optionalString(value);
        if (stringValue == null) {
            throw new IllegalArgumentException("OAuth " + fieldName + " is missing");
        }
        return stringValue;
    }
}
