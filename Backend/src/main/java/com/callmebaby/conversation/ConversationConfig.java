package com.callmebaby.conversation;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.web.client.RestClient;

/** 실시간 토픽 AI 호출 Client 구성 */
@Configuration
@EnableScheduling
@EnableConfigurationProperties({
        TopicIntegrationProperties.class,
        ConversationSignalQueueProperties.class
})
public class ConversationConfig {

    @Bean
    public AiTopicClient aiTopicClient(TopicIntegrationProperties properties) {
        TopicIntegrationProperties.Ai ai = properties.ai();
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(ai.connectTimeout());
        requestFactory.setReadTimeout(ai.readTimeout());

        RestClient restClient = RestClient.builder()
                .baseUrl(ai.baseUrl().toString())
                .defaultHeader(AiTopicClient.INTERNAL_API_KEY_HEADER, ai.internalApiKey())
                .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                .requestFactory(requestFactory)
                .build();
        return new AiTopicClient(restClient);
    }
}
