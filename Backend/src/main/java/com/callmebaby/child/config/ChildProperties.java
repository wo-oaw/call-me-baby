package com.callmebaby.child.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.child")
public record ChildProperties(int maxCount) {
    public ChildProperties {
        if (maxCount <= 0) {
            throw new IllegalArgumentException("Child max count must be positive");
        }
    }
}
