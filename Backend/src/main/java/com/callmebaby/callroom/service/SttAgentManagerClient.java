package com.callmebaby.callroom.service;

import java.util.Map;

import com.callmebaby.callroom.config.SttAgentManagerProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Service
public class SttAgentManagerClient {
    private static final Logger log = LoggerFactory.getLogger(SttAgentManagerClient.class);
    private static final String INTERNAL_API_KEY_HEADER = "X-Internal-Api-Key";

    private final SttAgentManagerProperties properties;
    private final RestClient restClient;

    public SttAgentManagerClient(SttAgentManagerProperties properties) {
        this.properties = properties;
        this.restClient = buildRestClient(properties);
    }

    public void startAgent(Integer callRoomId, Integer childId) {
        if (!properties.enabled()) {
            return;
        }
        try {
            restClient.post()
                    .uri("/internal/stt-agents")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of(
                            "callRoomId", callRoomId,
                            "childId", childId
                    ))
                    .retrieve()
                    .toBodilessEntity();
            log.info("event=stt_agent_start_requested callRoomId={} childId={}", callRoomId, childId);
        } catch (RestClientException exception) {
            log.warn(
                    "event=stt_agent_start_failed callRoomId={} childId={} errorType={}",
                    callRoomId,
                    childId,
                    exception.getClass().getSimpleName()
            );
        }
    }

    public void stopAgent(Integer callRoomId) {
        if (!properties.enabled()) {
            return;
        }
        try {
            restClient.post()
                    .uri("/internal/stt-agents/{callRoomId}/stop", callRoomId)
                    .retrieve()
                    .toBodilessEntity();
            log.info("event=stt_agent_stop_requested callRoomId={}", callRoomId);
        } catch (RestClientException exception) {
            log.warn(
                    "event=stt_agent_stop_failed callRoomId={} errorType={}",
                    callRoomId,
                    exception.getClass().getSimpleName()
            );
        }
    }

    private RestClient buildRestClient(SttAgentManagerProperties properties) {
        if (!properties.enabled()) {
            return RestClient.create();
        }

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(properties.connectTimeout());
        requestFactory.setReadTimeout(properties.readTimeout());

        return RestClient.builder()
                .baseUrl(properties.baseUrl().toString())
                .defaultHeader(INTERNAL_API_KEY_HEADER, properties.internalApiKey())
                .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                .requestFactory(requestFactory)
                .build();
    }
}
