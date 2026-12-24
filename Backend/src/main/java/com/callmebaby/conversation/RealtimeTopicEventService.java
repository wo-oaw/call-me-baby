package com.callmebaby.conversation;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.EnumSet;
import java.util.List;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.entity.RoomStatus;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.interest.entity.ChildInterestStatus;
import com.callmebaby.interest.repository.ChildInterestRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/** Agent STT 검증과 AI 토픽 분석 연결 */
@Service
public class RealtimeTopicEventService {
    private static final Logger log = LoggerFactory.getLogger(RealtimeTopicEventService.class);
    private static final EnumSet<RoomStatus> ANALYZABLE_STATUSES = EnumSet.of(
            RoomStatus.WAITING,
            RoomStatus.ACTIVE
    );

    private final CallRoomRepository callRoomRepository;
    private final ChildInterestRepository childInterestRepository;
    private final AiTopicClient aiTopicClient;
    private final ConversationSuggestionService suggestionService;
    private final ConversationSuggestionEventBroker eventBroker;
    private final TopicIntegrationProperties properties;
    private final SttTranscriptStore sttTranscriptStore;
    private final SttTextQualityPolicy textQualityPolicy;

    public RealtimeTopicEventService(
            CallRoomRepository callRoomRepository,
            ChildInterestRepository childInterestRepository,
            AiTopicClient aiTopicClient,
            ConversationSuggestionService suggestionService,
            ConversationSuggestionEventBroker eventBroker,
            TopicIntegrationProperties properties,
            SttTranscriptStore sttTranscriptStore,
            SttTextQualityPolicy textQualityPolicy
    ) {
        this.callRoomRepository = callRoomRepository;
        this.childInterestRepository = childInterestRepository;
        this.aiTopicClient = aiTopicClient;
        this.suggestionService = suggestionService;
        this.eventBroker = eventBroker;
        this.properties = properties;
        this.sttTranscriptStore = sttTranscriptStore;
        this.textQualityPolicy = textQualityPolicy;
    }

    public AiTopicClient.AnalyzeEventResult process(
            Integer callRoomId,
            String providedApiKey,
            SttEvent event
    ) {
        verifyAgent(providedApiKey);
        CallRoom callRoom = callRoomRepository.findByIdAndChild_Id(callRoomId, event.childId())
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (!ANALYZABLE_STATUSES.contains(callRoom.getRoomStatus())) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        if ("CHILD".equals(event.speaker())) {
            SttTextQualityPolicy.Assessment quality = textQualityPolicy.assess(event.text());
            if (!quality.accepted()) {
                log.info(
                        "event=stt_topic_input_filtered eventId={} textLength={} compactLength={} "
                                + "repetitionRatio={} reason={}",
                        event.eventId(),
                        quality.textLength(),
                        quality.compactLength(),
                        quality.repetitionRatio(),
                        quality.reason()
                );
                return new AiTopicClient.AnalyzeEventResult(false, event.eventId(), List.of());
            }
        }

        sttTranscriptStore.save(callRoomId, new SttTranscriptStore.SttTranscriptEvent(
                event.eventId(),
                event.childId(),
                event.utteranceIndex(),
                event.speaker(),
                event.text()
        ));

        if (!"CHILD".equals(event.speaker())) {
            return new AiTopicClient.AnalyzeEventResult(false, event.eventId(), List.of());
        }

        List<AiTopicClient.ActiveInterest> activeInterests = childInterestRepository
                .findAllByChild_IdAndStatusAndInterest_ActiveTrueOrderByInterest_IdAsc(
                        event.childId(),
                        ChildInterestStatus.ACTIVE
                )
                .stream()
                .map(childInterest -> new AiTopicClient.ActiveInterest(
                        childInterest.getInterest().getId(),
                        null,
                        childInterest.getInterest().getName(),
                        childInterest.getInterest().getCategory()
                ))
                .toList();

        AiTopicClient.AnalyzeEventResult analysis = aiTopicClient.analyze(new AiTopicClient.AnalyzeEventRequest(
                new AiTopicClient.FinalChildSttEvent(
                        event.schemaVersion(),
                        event.eventId(),
                        callRoomId,
                        event.childId(),
                        event.utteranceIndex(),
                        event.speaker(),
                        event.isFinal(),
                        event.text()
                ),
                activeInterests
        ));
        suggestionService.saveTopicConfirmations(callRoomId, event.childId(), analysis)
                .forEach(suggestion -> eventBroker.publish(callRoomId, suggestion));
        return analysis;
    }

    private void verifyAgent(String providedApiKey) {
        byte[] expected = properties.agent().internalApiKey().getBytes(StandardCharsets.UTF_8);
        byte[] provided = providedApiKey == null
                ? new byte[0]
                : providedApiKey.getBytes(StandardCharsets.UTF_8);
        if (!MessageDigest.isEqual(expected, provided)) {
            throw new BusinessException(ErrorCode.INVALID_INTERNAL_API_KEY);
        }
    }

    public record SttEvent(
            String schemaVersion,
            String eventId,
            Integer childId,
            Integer utteranceIndex,
            String speaker,
            Boolean isFinal,
            String text
    ) {
    }
}
