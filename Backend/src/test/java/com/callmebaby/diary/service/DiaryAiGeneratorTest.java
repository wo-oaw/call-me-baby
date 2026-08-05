package com.callmebaby.diary.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.when;

import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.child.entity.Child;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.conversation.AiTopicClient;
import com.callmebaby.conversation.SttTranscriptStore;
import com.callmebaby.diary.config.DiaryAiProperties;
import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.entity.DiaryFailureCode;
import com.callmebaby.parent.entity.Parent;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tools.jackson.databind.ObjectMapper;

@ExtendWith(MockitoExtension.class)
class DiaryAiGeneratorTest {
    @Mock
    private DiaryRegenerationSourceStore regenerationSourceStore;

    @Mock
    private AiTopicClient aiTopicClient;

    @Test
    void mapsInsufficientChildSpeechResponseToKnownGenerationFailure() throws Exception {
        byte[] responseBody = ("{\"detail\":{\"code\":\"INSUFFICIENT_CHILD_SPEECH\"," +
                "\"message\":\"insufficient\"}}")
                .getBytes(StandardCharsets.UTF_8);
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/internal/ai/diaries/generate", exchange -> {
            exchange.getRequestBody().readAllBytes();
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(422, responseBody.length);
            exchange.getResponseBody().write(responseBody);
            exchange.close();
        });
        server.start();

        try {
            Diary diary = diary();
            when(regenerationSourceStore.findOrCreate(diary)).thenReturn(List.of(
                    new SttTranscriptStore.SttTranscriptEvent(
                            "event-1",
                            null,
                            0,
                            "CHILD",
                            "어어어어어"
                    )
            ));
            when(regenerationSourceStore.findGeneratedBodies(diary.getId())).thenReturn(List.of());
            when(aiTopicClient.getSnapshot(null, null)).thenReturn(
                    new AiTopicClient.TopicSessionSnapshot("1.0", null, null, List.of())
            );
            DiaryAiGenerator generator = new DiaryAiGenerator(
                    new DiaryAiProperties(
                            true,
                            URI.create("http://127.0.0.1:" + server.getAddress().getPort()),
                            "test-internal-key",
                            Duration.ofSeconds(1),
                            Duration.ofSeconds(1)
                    ),
                    regenerationSourceStore,
                    aiTopicClient,
                    new ObjectMapper()
            );

            DiaryGenerationException exception = assertThrows(
                    DiaryGenerationException.class,
                    () -> generator.generate(diary)
            );

            assertEquals(DiaryFailureCode.INSUFFICIENT_CHILD_SPEECH, exception.failureCode());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void rejectsAiBodyOverDiaryCharacterLimit() throws Exception {
        String overLimitBody = "가".repeat(Diary.BODY_MAX_LENGTH + 1);
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/internal/ai/diaries/generate", exchange -> {
            String requestBody = new String(
                    exchange.getRequestBody().readAllBytes(),
                    StandardCharsets.UTF_8
            );
            Matcher requestId = Pattern.compile("\\\"requestId\\\"\\s*:\\s*\\\"([^\\\"]+)\\\"")
                    .matcher(requestBody);
            if (!requestId.find()) {
                exchange.sendResponseHeaders(400, -1);
                exchange.close();
                return;
            }
            byte[] responseBody = ("{\"success\":true,\"data\":{"
                    + "\"requestId\":\"" + requestId.group(1) + "\","
                    + "\"body\":\"" + overLimitBody + "\"}}")
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, responseBody.length);
            exchange.getResponseBody().write(responseBody);
            exchange.close();
        });
        server.start();

        try {
            Diary diary = diary();
            when(regenerationSourceStore.findOrCreate(diary)).thenReturn(List.of(
                    new SttTranscriptStore.SttTranscriptEvent(
                            "event-1",
                            null,
                            0,
                            "CHILD",
                            "오늘 그림을 그렸어"
                    )
            ));
            when(regenerationSourceStore.findGeneratedBodies(diary.getId())).thenReturn(List.of());
            when(aiTopicClient.getSnapshot(null, null)).thenReturn(
                    new AiTopicClient.TopicSessionSnapshot("1.0", null, null, List.of())
            );
            DiaryAiGenerator generator = generator(server);

            BusinessException exception = assertThrows(
                    BusinessException.class,
                    () -> generator.generate(diary)
            );

            assertEquals(ErrorCode.AI_SERVICE_UNAVAILABLE, exception.errorCode());
        } finally {
            server.stop(0);
        }
    }

    private DiaryAiGenerator generator(HttpServer server) {
        return new DiaryAiGenerator(
                new DiaryAiProperties(
                        true,
                        URI.create("http://127.0.0.1:" + server.getAddress().getPort()),
                        "test-internal-key",
                        Duration.ofSeconds(1),
                        Duration.ofSeconds(1)
                ),
                regenerationSourceStore,
                aiTopicClient,
                new ObjectMapper()
        );
    }

    private Diary diary() {
        Parent parent = Parent.create("Parent");
        Child child = Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        );
        return Diary.create(CallRoom.create(child), LocalDate.of(2026, 8, 5));
    }
}
