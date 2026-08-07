package com.callmebaby.callroom.controller;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.entity.RoomStatus;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.callroom.service.CallRoomRedisService;
import com.callmebaby.callroom.service.CallRoomService;
import com.callmebaby.callroom.service.DrawingStorageService;
import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.diary.repository.DiaryRepository;
import com.callmebaby.integration.livekit.config.LiveKitProperties;
import com.callmebaby.interest.service.PostCallInterestAnalysisProcessor;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class CallRoomLiveKitIntegrationTest {
    private final Map<String, String> invitePayloads = new ConcurrentHashMap<>();
    private final Map<String, String> guestSessionPayloads = new ConcurrentHashMap<>();
    private final Set<String> participantIdentities = ConcurrentHashMap.newKeySet();

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private ChildRepository childRepository;

    @Autowired
    private CallRoomRepository callRoomRepository;

    @Autowired
    private CallRoomService callRoomService;

    @Autowired
    private DiaryRepository diaryRepository;

    @Autowired
    private LiveKitProperties liveKitProperties;

    @MockitoBean
    private CallRoomRedisService redisService;

    @MockitoBean
    private DrawingStorageService drawingStorageService;

    @MockitoBean
    private PostCallInterestAnalysisProcessor postCallInterestAnalysisProcessor;

    @BeforeEach
    void setUp() {
        invitePayloads.clear();
        guestSessionPayloads.clear();
        participantIdentities.clear();
        doAnswer(invocation -> {
            invitePayloads.put(invocation.getArgument(0), invocation.getArgument(1));
            return null;
        }).when(redisService).saveInvite(anyString(), anyString());
        when(redisService.findInvite(anyString()))
                .thenAnswer(invocation -> java.util.Optional.ofNullable(
                        invitePayloads.get(invocation.getArgument(0))
                ));
        doAnswer(invocation -> {
            guestSessionPayloads.put(invocation.getArgument(0), invocation.getArgument(1));
            return null;
        }).when(redisService).saveGuestSession(anyString(), anyString());
        when(redisService.findGuestSession(anyString()))
                .thenAnswer(invocation -> java.util.Optional.ofNullable(
                        guestSessionPayloads.get(invocation.getArgument(0))
                ));
        when(redisService.isParticipantPresent(any(Integer.class), anyString()))
                .thenAnswer(invocation -> participantIdentities.contains(invocation.getArgument(1)));
        doAnswer(invocation -> {
            participantIdentities.add(invocation.getArgument(1));
            return null;
        }).when(redisService).markParticipantJoined(any(Integer.class), anyString());
        doAnswer(invocation -> {
            participantIdentities.remove(invocation.getArgument(1));
            return null;
        }).when(redisService).markParticipantLeft(any(Integer.class), anyString());
    }

    @Test
    void parentAndChildJoinSameLiveKitRoomWithDifferentIdentitiesThenRoomFinishes() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Integration Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));

        MvcResult createResult = mockMvc.perform(post("/api/call-rooms")
                        .contentType(APPLICATION_JSON)
                        .content("{\"childId\":%d}".formatted(child.getId()))
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.roomStatus").value("WAITING"))
                .andExpect(jsonPath("$.data.participantRole").value("PARENT"))
                .andExpect(jsonPath("$.data.elapsedSeconds").value(0))
                .andExpect(jsonPath("$.data.serverNow").isNotEmpty())
                .andReturn();

        String createBody = createResult.getResponse().getContentAsString();
        String inviteToken = responseValue(createBody, "inviteToken");
        String parentToken = responseValue(createBody, "livekitToken");
        Integer callRoomId = Integer.valueOf(responseValue(createBody, "callRoomId"));

        MvcResult joinResult = mockMvc.perform(post("/api/call-invites/{inviteToken}/join", inviteToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.callRoomId").value(callRoomId))
                .andExpect(jsonPath("$.data.participantRole").value("CHILD"))
                .andExpect(jsonPath("$.data.startedAt").isNotEmpty())
                .andExpect(jsonPath("$.data.elapsedSeconds").value(0))
                .andExpect(jsonPath("$.data.serverNow").isNotEmpty())
                .andReturn();

        String childToken = responseValue(
                joinResult.getResponse().getContentAsString(),
                "livekitToken"
        );

        String childIdentity = "child-%d-room-%d".formatted(child.getId(), callRoomId);
        callRoomService.synchronizeParticipantLeft(callRoomId, childIdentity, 1);

        MvcResult reconnectResult = mockMvc.perform(post("/api/call-invites/{inviteToken}/join", inviteToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.callRoomId").value(callRoomId))
                .andExpect(jsonPath("$.data.participantRole").value("CHILD"))
                .andExpect(jsonPath("$.data.startedAt").isNotEmpty())
                .andExpect(jsonPath("$.data.serverNow").isNotEmpty())
                .andReturn();
        String reconnectToken = responseValue(
                reconnectResult.getResponse().getContentAsString(),
                "livekitToken"
        );

        when(redisService.isParticipantPresent(callRoomId, childIdentity)).thenReturn(true);

        mockMvc.perform(post("/api/call-invites/{inviteToken}/join", inviteToken))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("CHILD_ALREADY_IN_CALL"));

        CallRoom activeRoom = callRoomRepository.findById(callRoomId).orElseThrow();

        assertThat(activeRoom.getRoomStatus()).isEqualTo(RoomStatus.ACTIVE);
        assertThat(activeRoom.getStartedAt()).isNotNull();
        ReflectionTestUtils.setField(activeRoom, "startedAt", Instant.now().minusSeconds(60));
        callRoomRepository.saveAndFlush(activeRoom);
        assertThat(tokenPayload(parentToken))
                .contains("\"sub\":\"parent-%d-room-%d\"".formatted(parent.getId(), callRoomId))
                .contains("\"room\":\"call-room-%d\"".formatted(callRoomId))
                .contains("\"canPublishData\":true");
        assertThat(tokenPayload(childToken))
                .contains("\"sub\":\"child-%d-room-%d\"".formatted(child.getId(), callRoomId))
                .contains("\"room\":\"call-room-%d\"".formatted(callRoomId))
                .contains("\"canPublishData\":true");
        assertThat(parentToken).isNotEqualTo(childToken);
        assertThat(tokenPayload(reconnectToken))
                .contains("\"sub\":\"child-%d-room-%d\"".formatted(child.getId(), callRoomId))
                .contains("\"room\":\"call-room-%d\"".formatted(callRoomId));

        String roomFinishedBody = "{\"event\":\"room_finished\","
                + "\"room\":{\"name\":\"call-room-" + callRoomId + "\"}}";
        mockMvc.perform(post("/api/webhooks/livekit")
                        .contentType(APPLICATION_JSON)
                        .content(roomFinishedBody)
                        .header("Authorization", authorizationFor(roomFinishedBody)))
                .andExpect(status().isNoContent());

        CallRoom activeRoomAfterWebhook = callRoomRepository.findById(callRoomId).orElseThrow();
        assertThat(activeRoomAfterWebhook.getRoomStatus()).isEqualTo(RoomStatus.ACTIVE);

        when(redisService.isReconnectionTerminationExpired(eq(callRoomId), any(Instant.class)))
                .thenReturn(true);
        when(redisService.hasPendingReconnectionTermination(callRoomId)).thenReturn(true);
        callRoomService.finishExpiredReconnectionGrace(callRoomId);

        CallRoom endedRoom = callRoomRepository.findById(callRoomId).orElseThrow();
        assertThat(endedRoom.getRoomStatus()).isEqualTo(RoomStatus.ENDED);
        assertThat(endedRoom.getEndedAt()).isNotNull();

        String objectKey = "drawings/final/parents/%d/children/%d/call-rooms/%d/%s.png".formatted(
                parent.getId(),
                child.getId(),
                callRoomId,
                "550e8400-e29b-41d4-a716-446655440000"
        );
        when(drawingStorageService.issueDownloadUrl(objectKey))
                .thenReturn("https://s3.example.com/integration-drawing.png");

        MvcResult drawingResult = mockMvc.perform(put("/api/call-rooms/{callRoomId}/drawing", callRoomId)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "objectKey": "%s",
                                  "contentType": "image/png"
                                }
                                """.formatted(objectKey))
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.callRoomId").value(callRoomId))
                .andExpect(jsonPath("$.data.childId").value(child.getId()))
                .andExpect(jsonPath("$.data.drawingUrl")
                        .value("https://s3.example.com/integration-drawing.png"))
                .andReturn();

        Integer diaryId = Integer.valueOf(responseValue(
                drawingResult.getResponse().getContentAsString(),
                "diaryId"
        ));

        mockMvc.perform(get("/api/diaries")
                        .param("childId", child.getId().toString())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value(diaryId))
                .andExpect(jsonPath("$.data.items[0].callRoomId").value(callRoomId))
                .andExpect(jsonPath("$.data.items[0].childName").value("Child"))
                .andExpect(jsonPath("$.data.items[0].drawingUrl")
                        .value("https://s3.example.com/integration-drawing.png"))
                .andExpect(jsonPath("$.data.items[0].callStartedAt").isNotEmpty())
                .andExpect(jsonPath("$.data.items[0].callEndedAt").isNotEmpty());

        mockMvc.perform(get("/api/diaries/{diaryId}", diaryId)
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(diaryId))
                .andExpect(jsonPath("$.data.callRoomId").value(callRoomId))
                .andExpect(jsonPath("$.data.childId").value(child.getId()))
                .andExpect(jsonPath("$.data.drawingUrl")
                        .value("https://s3.example.com/integration-drawing.png"))
                .andExpect(jsonPath("$.data.callStartedAt").isNotEmpty())
                .andExpect(jsonPath("$.data.callEndedAt").isNotEmpty());
    }

    @Test
    void reissuesChildLiveKitTokenFromGuestSessionHeaderAfterJoin() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Guest Session Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));

        MvcResult createResult = mockMvc.perform(post("/api/call-rooms")
                        .contentType(APPLICATION_JSON)
                        .content("{\"childId\":%d}".formatted(child.getId()))
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isCreated())
                .andReturn();
        String createBody = createResult.getResponse().getContentAsString();
        String inviteToken = responseValue(createBody, "inviteToken");
        Integer callRoomId = Integer.valueOf(responseValue(createBody, "callRoomId"));

        MvcResult joinResult = mockMvc.perform(post("/api/call-invites/{inviteToken}/join", inviteToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.participantRole").value("CHILD"))
                .andReturn();
        String guestSessionToken = responseValue(
                joinResult.getResponse().getContentAsString(),
                "guestSessionToken"
        );

        mockMvc.perform(post("/api/call-invites/guest-session/livekit-token")
                        .header("X-Guest-Session-Token", guestSessionToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.callRoomId").value(callRoomId))
                .andExpect(jsonPath("$.data.participantRole").value("CHILD"))
                .andExpect(jsonPath("$.data.livekitToken").isNotEmpty())
                .andExpect(jsonPath("$.data.livekitUrl").value(liveKitProperties.url()));
    }

    @Test
    void allowsOnlyOneChildWhenTwoJoinRequestsArriveAtTheSameTime() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Concurrent Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));

        MvcResult createResult = mockMvc.perform(post("/api/call-rooms")
                        .contentType(APPLICATION_JSON)
                        .content("{\"childId\":%d}".formatted(child.getId()))
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isCreated())
                .andReturn();
        String inviteToken = responseValue(
                createResult.getResponse().getContentAsString(),
                "inviteToken"
        );

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            List<Integer> statuses = executor.invokeAll(List.of(
                    joinRequest(inviteToken),
                    joinRequest(inviteToken)
            )).stream().map(future -> {
                try {
                    return future.get();
                } catch (Exception exception) {
                    throw new AssertionError(exception);
                }
            }).toList();

            assertThat(statuses).containsExactlyInAnyOrder(200, 409);
        } finally {
            executor.shutdownNow();
        }
    }

    private Callable<Integer> joinRequest(String inviteToken) {
        return () -> mockMvc.perform(post("/api/call-invites/{inviteToken}/join", inviteToken))
                .andReturn()
                .getResponse()
                .getStatus();
    }

    @Test
    void parentSavesCanvasSnapshotForOwnedCallRoom() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Canvas Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        when(redisService.saveCanvasSnapshotIfVersionNewer(eq(callRoom.getId()), eq(2), anyString()))
                .thenReturn(true);

        mockMvc.perform(put("/api/call-rooms/{callRoomId}/canvas-snapshot", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "version": 2,
                                  "width": 1024,
                                  "height": 768,
                                  "objects": [
                                    {
                                      "type": "path",
                                      "strokeId": "stroke-1"
                                    }
                                  ]
                                }
                                """)
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.callRoomId").value(callRoom.getId()))
                .andExpect(jsonPath("$.data.version").value(2))
                .andExpect(jsonPath("$.data.savedAt").exists());

        ArgumentCaptor<String> snapshotPayloadCaptor = ArgumentCaptor.forClass(String.class);
        verify(redisService).saveCanvasSnapshotIfVersionNewer(eq(callRoom.getId()), eq(2), snapshotPayloadCaptor.capture());
        assertThat(snapshotPayloadCaptor.getValue())
                .contains("\"callRoomId\":" + callRoom.getId())
                .contains("\"version\":2")
                .contains("\"width\":1024")
                .contains("\"height\":768")
                .contains("\"strokeId\":\"stroke-1\"")
                .contains("\"savedAt\":");
    }

    @Test
    void rejectsStaleCanvasSnapshotVersion() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Canvas Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        when(redisService.saveCanvasSnapshotIfVersionNewer(eq(callRoom.getId()), eq(2), anyString()))
                .thenReturn(false);

        mockMvc.perform(put("/api/call-rooms/{callRoomId}/canvas-snapshot", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "version": 2,
                                  "width": 1024,
                                  "height": 768,
                                  "objects": []
                                }
                                """)
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("CANVAS_SNAPSHOT_VERSION_CONFLICT"));
    }

    @Test
    void returnsInternalServerErrorWhenRedisFailsToSaveCanvasSnapshot() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Canvas Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        when(redisService.saveCanvasSnapshotIfVersionNewer(eq(callRoom.getId()), eq(2), anyString()))
                .thenThrow(new BusinessException(ErrorCode.INTERNAL_SERVER_ERROR));

        mockMvc.perform(put("/api/call-rooms/{callRoomId}/canvas-snapshot", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "version": 2,
                                  "width": 1024,
                                  "height": 768,
                                  "objects": []
                                }
                                """)
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("INTERNAL_SERVER_ERROR"));
    }

    @Test
    @Disabled("임시: 앞선 테스트 클래스가 남긴 Mockito stubbing 상태 때문에 "
            + "setUp 첫 stubbing에서 UnfinishedStubbingException이 난다. "
            + "오염원 특정 후 복구할 것.")
    void parentGetsCanvasSnapshotForOwnedCallRoom() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Canvas Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        when(redisService.findCanvasSnapshot(callRoom.getId())).thenReturn(Optional.of("""
                {
                  "callRoomId": %d,
                  "version": 2,
                  "width": 1024,
                  "height": 768,
                  "objects": [
                    {
                      "type": "path",
                      "strokeId": "stroke-1"
                    }
                  ],
                  "savedAt": "2026-07-29T00:00:00Z"
                }
                """.formatted(callRoom.getId())));

        mockMvc.perform(get("/api/call-rooms/{callRoomId}/canvas-snapshot", callRoom.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.callRoomId").value(callRoom.getId()))
                .andExpect(jsonPath("$.data.version").value(2))
                .andExpect(jsonPath("$.data.width").value(1024))
                .andExpect(jsonPath("$.data.height").value(768))
                .andExpect(jsonPath("$.data.objects[0].strokeId").value("stroke-1"))
                .andExpect(jsonPath("$.data.savedAt").value("2026-07-29T00:00:00Z"));
    }

    @Test
    void returnsInternalServerErrorWhenRedisFailsToGetCanvasSnapshot() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Canvas Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        doThrow(new BusinessException(ErrorCode.INTERNAL_SERVER_ERROR))
                .when(redisService).findCanvasSnapshot(callRoom.getId());

        mockMvc.perform(get("/api/call-rooms/{callRoomId}/canvas-snapshot", callRoom.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("INTERNAL_SERVER_ERROR"));
    }

    @Test
    void parentGetsNullWhenCanvasSnapshotDoesNotExistForOwnedCallRoom() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Canvas Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        when(redisService.findCanvasSnapshot(callRoom.getId())).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/call-rooms/{callRoomId}/canvas-snapshot", callRoom.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data").doesNotExist());
    }

    @Test
    void parentConfirmsFinalDrawingForEndedCallRoom() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Drawing Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        callRoom.activate(java.time.Instant.now().minusSeconds(60));
        callRoom.end(java.time.Instant.now());
        callRoomRepository.saveAndFlush(callRoom);
        String objectKey = "drawings/final/parents/%d/children/%d/call-rooms/%d/%s.png".formatted(
                parent.getId(),
                child.getId(),
                callRoom.getId(),
                "550e8400-e29b-41d4-a716-446655440000"
        );
        when(drawingStorageService.issueDownloadUrl(objectKey))
                .thenReturn("https://s3.example.com/drawing.png");

        mockMvc.perform(put("/api/call-rooms/{callRoomId}/drawing", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "objectKey": "%s",
                                  "contentType": "image/png"
                                }
                                """.formatted(objectKey))
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.diaryId").isNumber())
                .andExpect(jsonPath("$.data.callRoomId").value(callRoom.getId()))
                .andExpect(jsonPath("$.data.childId").value(child.getId()))
                .andExpect(jsonPath("$.data.diaryDate")
                        .value(java.time.LocalDate.now(java.time.ZoneOffset.UTC).toString()))
                .andExpect(jsonPath("$.data.drawingObjectKey").value(objectKey))
                .andExpect(jsonPath("$.data.drawingUrl").value("https://s3.example.com/drawing.png"))
                .andExpect(jsonPath("$.data.confirmedAt").exists());

        assertThat(diaryRepository.findByCallRoom_Id(callRoom.getId()))
                .get()
                .extracting("drawingObjectKey")
                .isEqualTo(objectKey);
        verify(drawingStorageService).validateFinalDrawingObjectKey(
                parent.getId(),
                child.getId(),
                callRoom.getId(),
                objectKey,
                "image/png"
        );
    }

    private String responseValue(String responseBody, String fieldName) {
        String marker = "\"" + fieldName + "\":";
        int valueStart = responseBody.indexOf(marker);
        assertThat(valueStart).as("response field %s", fieldName).isGreaterThanOrEqualTo(0);
        valueStart += marker.length();

        if (responseBody.charAt(valueStart) == '"') {
            int stringEnd = responseBody.indexOf('"', valueStart + 1);
            return responseBody.substring(valueStart + 1, stringEnd);
        }

        int valueEnd = valueStart;
        while (valueEnd < responseBody.length()
                && Character.isDigit(responseBody.charAt(valueEnd))) {
            valueEnd++;
        }
        return responseBody.substring(valueStart, valueEnd);
    }

    private String tokenPayload(String token) {
        return new String(
                Base64.getUrlDecoder().decode(token.split("\\.")[1]),
                StandardCharsets.UTF_8
        );
    }

    private String authorizationFor(String body) {
        String header = base64Url("{\"alg\":\"HS256\",\"typ\":\"JWT\"}");
        String payload = base64Url("{\"iss\":\"" + liveKitProperties.apiKey()
                + "\",\"sha256\":\"" + sha256(body) + "\"}");
        String signingInput = header + "." + payload;
        return signingInput + "." + base64Url(hmacSha256(signingInput));
    }

    private String sha256(String value) {
        try {
            return Base64.getEncoder().encodeToString(
                    MessageDigest.getInstance("SHA-256")
                            .digest(value.getBytes(StandardCharsets.UTF_8))
            );
        } catch (Exception exception) {
            throw new AssertionError(exception);
        }
    }

    private String base64Url(String value) {
        return Base64.getUrlEncoder().withoutPadding()
                .encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }

    private String base64Url(byte[] value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
    }

    private byte[] hmacSha256(String value) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(
                    liveKitProperties.apiSecret().getBytes(StandardCharsets.UTF_8),
                    "HmacSHA256"
            ));
            return mac.doFinal(value.getBytes(StandardCharsets.UTF_8));
        } catch (Exception exception) {
            throw new AssertionError(exception);
        }
    }
}
