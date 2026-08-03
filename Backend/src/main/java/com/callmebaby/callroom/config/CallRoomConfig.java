package com.callmebaby.callroom.config;

import java.util.concurrent.Executor;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/** 통화방 설정 */
@Configuration
@EnableAsync
@EnableConfigurationProperties({
        CallRoomProperties.class,
        SttAgentManagerProperties.class
})
public class CallRoomConfig {

    /** STT Agent 생명주기 전용 실행기 */
    @Bean(name = "sttAgentTaskExecutor")
    public Executor sttAgentTaskExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(1);
        executor.setQueueCapacity(100);
        executor.setThreadNamePrefix("stt-agent-lifecycle-");
        executor.initialize();
        return executor;
    }
}
