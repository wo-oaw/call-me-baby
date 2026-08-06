package com.callmebaby.common;

import java.time.Instant;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.Environment;
import org.springframework.test.context.ActiveProfiles;

import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
@ActiveProfiles("dev")
class TimeZoneContractTest {

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private Environment environment;

    @Test
    void persistsJdbcTimestampsWithUtcBinding() {
        assertEquals(
                "UTC",
                environment.getProperty("spring.jpa.properties.hibernate.jdbc.time_zone")
        );
    }

    @Test
    void serializesInstantAsUtcIso8601() throws Exception {
        String json = objectMapper.writeValueAsString(
                Map.of("timestamp", Instant.parse("2026-08-06T03:30:00Z"))
        );

        assertTrue(json.contains("\"timestamp\":\"2026-08-06T03:30:00Z\""));
    }
}
