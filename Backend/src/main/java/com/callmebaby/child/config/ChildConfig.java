package com.callmebaby.child.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(ChildProperties.class)
public class ChildConfig {
}
