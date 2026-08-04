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

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.child.entity.Child;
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
