package com.callmebaby.interest.config;

import java.util.concurrent.Executor;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/** 통화 후 관심사 분석 실행 설정 */
@Configuration
@EnableAsync
@EnableConfigurationProperties(PostCallInterestAnalysisProperties.class)
public class PostCallInterestAnalysisConfig {

    /** 관심사 분석 전용 실행기 */
    @Bean(name = "interestAnalysisTaskExecutor")
    public Executor interestAnalysisTaskExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(4);
        executor.setQueueCapacity(100);
        executor.setThreadNamePrefix("interest-analysis-");
        executor.initialize();
        return executor;
    }
}
