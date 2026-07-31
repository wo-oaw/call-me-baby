package com.callmebaby.diary.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(DiaryAiProperties.class)
public class DiaryConfig {
}
