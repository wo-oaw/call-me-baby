package com.callmebaby.conversation;

import java.util.List;

import com.callmebaby.common.response.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** LiveKit Agent의 확정 아이 STT 수신 */
@Validated
@RestController
@RequestMapping("/internal/call-rooms")
public class RealtimeTopicEventController {
    private static final String INTERNAL_API_KEY_HEADER = "X-Internal-Api-Key";

    private final RealtimeTopicEventService service;

    public RealtimeTopicEventController(RealtimeTopicEventService service) {
        this.service = service;
    }

    @PostMapping("/{callRoomId}/stt-events")
    public ApiResponse<ProcessSttEventResponse> process(
            @PathVariable @Positive Integer callRoomId,
            @RequestHeader(value = INTERNAL_API_KEY_HEADER, required = false) String internalApiKey,
            @Valid @RequestBody SttEventRequest request
    ) {
        AiTopicClient.AnalyzeEventResult result = service.process(
                callRoomId,
                internalApiKey,
                new RealtimeTopicEventService.SttEvent(
                        request.schemaVersion(),
                        request.eventId(),
                        request.childId(),
                        request.utteranceIndex(),
                        request.speaker(),
                        request.isFinal(),
                        request.text()
                )
        );

        List<EligibleTopicResponse> eligibleTopics = result.topics().stream()
                .filter(AiTopicClient.TopicCandidate::realtimePromptEligible)
                .map(topic -> new EligibleTopicResponse(
                        topic.topicKey(),
                        topic.topicName(),
                        topic.promptText()
                ))
                .toList();
        return ApiResponse.success(new ProcessSttEventResponse(
                callRoomId,
                request.childId(),
                result.eventId(),
                result.duplicateEvent(),
                eligibleTopics
        ));
    }

    public record SttEventRequest(
            @NotBlank @Pattern(regexp = "1\\.0") String schemaVersion,
            @NotBlank @Size(max = 128) String eventId,
            @NotNull @Positive Integer childId,
            @NotNull @PositiveOrZero Integer utteranceIndex,
            @NotBlank @Pattern(regexp = "CHILD|PARENT") String speaker,
            @NotNull @AssertTrue Boolean isFinal,
            @NotBlank @Size(max = 2000) String text
    ) {
    }

    public record ProcessSttEventResponse(
            Integer callRoomId,
            Integer childId,
            String eventId,
            boolean duplicateEvent,
            List<EligibleTopicResponse> eligibleTopics
    ) {
    }

    public record EligibleTopicResponse(
            String topicKey,
            String topicName,
            String promptText
    ) {
    }
}
