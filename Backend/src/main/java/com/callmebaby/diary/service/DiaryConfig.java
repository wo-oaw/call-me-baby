package com.callmebaby.diary.service;

import com.callmebaby.conversation.AiTopicClient;
import com.callmebaby.conversation.CallTranscriptStore;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/** 그림일기 AI Client 구성 */
@Configuration
@EnableConfigurationProperties(DiaryIntegrationProperties.class)
public class DiaryConfig {

    /** 그림일기 AI Client 생성 */
    @Bean
    public DiaryGenerator diaryGenerator(
            DiaryIntegrationProperties properties,
            CallTranscriptStore transcriptStore,
            AiTopicClient aiTopicClient
    ) {
        DiaryIntegrationProperties.Ai ai = properties.ai();
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(ai.connectTimeout());
        requestFactory.setReadTimeout(ai.readTimeout());

        RestClient restClient = RestClient.builder()
                .baseUrl(ai.baseUrl().toString())
                .defaultHeader(DiaryAiClient.INTERNAL_API_KEY_HEADER, ai.internalApiKey())
                .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                .requestFactory(requestFactory)
                .build();
        return new DiaryAiClient(restClient, transcriptStore, aiTopicClient);
    }
}
