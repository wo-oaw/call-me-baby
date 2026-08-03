package com.callmebaby.callroom.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties({
        CallRoomProperties.class,
        SttAgentManagerProperties.class
})
public class CallRoomConfig {
}
