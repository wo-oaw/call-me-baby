package com.callmebaby.callroom.service;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.callmebaby.callroom.config.CallRoomProperties;
import com.callmebaby.callroom.dto.CallRoomCreateRequest;
import com.callmebaby.callroom.dto.CallRoomCreateResponse;
import com.callmebaby.callroom.dto.ChildJoinResponse;
import com.callmebaby.callroom.dto.CallRoomLiveKitTokenResponse;
import com.callmebaby.callroom.dto.CallRoomStatusResponse;
import com.callmebaby.callroom.dto.CanvasSnapshotRequest;
import com.callmebaby.callroom.dto.CanvasSnapshotResponse;
import com.callmebaby.callroom.dto.CanvasSnapshotSaveResponse;
import com.callmebaby.callroom.dto.ConfirmDrawingRequest;
import com.callmebaby.callroom.dto.DrawingResponse;
import com.callmebaby.callroom.dto.DrawingUploadUrlRequest;
import com.callmebaby.callroom.dto.DrawingUploadUrlResponse;
import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.entity.ParticipantRole;
import com.callmebaby.callroom.entity.RoomStatus;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.repository.DiaryRepository;
import com.callmebaby.integration.livekit.config.LiveKitProperties;
import com.callmebaby.integration.livekit.service.LiveKitRoomStateService;
import com.callmebaby.integration.livekit.service.LiveKitTokenService;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class CallRoomServiceTest {
    private static final Instant NOW = Instant.parse("2026-07-29T00:00:00Z");

    private CallRoomRepository callRoomRepository;
    private DiaryRepository diaryRepository;
    private ChildRepository childRepository;
    private ParentRepository parentRepository;
    private CallRoomRedisService redisService;
    private LiveKitTokenService liveKitTokenService;
    private LiveKitRoomStateService liveKitRoomStateService;
    private DrawingStorageService drawingStorageService;
    private ObjectMapper objectMapper;
    private ApplicationEventPublisher eventPublisher;
    private CallRoomService service;

    @BeforeEach
    void setUp() {
        callRoomRepository = mock(CallRoomRepository.class);
        diaryRepository = mock(DiaryRepository.class);
        childRepository = mock(ChildRepository.class);
        parentRepository = mock(ParentRepository.class);
        redisService = mock(CallRoomRedisService.class);
        liveKitTokenService = mock(LiveKitTokenService.class);
        liveKitRoomStateService = mock(LiveKitRoomStateService.class);
        drawingStorageService = mock(DrawingStorageService.class);
        objectMapper = mock(ObjectMapper.class);
        eventPublisher = mock(ApplicationEventPublisher.class);

        CallRoomProperties properties = new CallRoomProperties(
                "http://localhost:5173/call/invites",
                3600,
                600,
                3600,
                3600,
                7200,
                7200,
                7200,
                300,
                3,
                45
        );
        CallRoomNamingPolicy namingPolicy = new CallRoomNamingPolicy();
        service = new CallRoomService(
                callRoomRepository,
                diaryRepository,
                childRepository,
                parentRepository,
                redisService,
                namingPolicy,
                properties,
                new LiveKitProperties("wss://livekit.example.com", "", "dev-key", "dev-secret", false),
                liveKitTokenService,
                liveKitRoomStateService,
                drawingStorageService,
                objectMapper,
                eventPublisher,
                new java.security.SecureRandom(),
                Clock.fixed(NOW, ZoneOffset.UTC)
        );
    }

    @Test
    void createsWaitingRoomAndBindsChildLockToPersistedRoom() throws Exception {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);

        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(childRepository.findByIdAndParent_Id(3, 1)).thenReturn(Optional.of(child));
        when(callRoomRepository.saveAndFlush(any(CallRoom.class))).thenReturn(callRoom);
        when(objectMapper.writeValueAsString(any())).thenReturn("{\"callRoomId\":15}");
        when(liveKitTokenService.issueParticipantToken(
                "call-room-15",
                "parent-1-room-15",
                "Parent",
                java.time.Duration.ofSeconds(3600)
        )).thenReturn("parent-token");

        CallRoomCreateResponse response = service.createCallRoom(1, new CallRoomCreateRequest(3));

        assertThat(response.callRoomId()).isEqualTo(15);
        assertThat(response.childId()).isEqualTo(3);
        assertThat(response.roomStatus()).isEqualTo(RoomStatus.WAITING);
        assertThat(response.inviteUrl().toString()).startsWith("http://localhost:5173/call/invites/");
        assertThat(response.livekitToken()).isEqualTo("parent-token");
        assertThat(response.participantRole()).isEqualTo(ParticipantRole.PARENT);
        verify(redisService).bindChildLockToCallRoom(3, 15);
        verify(redisService).saveInvite(eq(response.inviteToken()), eq("{\"callRoomId\":15}"));
    }

    @Test
    void doesNotExposeAnotherParentsRoom() {
        Parent parent = saveParent(1, "Parent");
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getCallRoom(1, 15))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.RESOURCE_NOT_FOUND);
    }

    @Test
    void issuesShortLivedParentTokenOnlyForOwnedJoinableRoom() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.of(callRoom));
        when(liveKitTokenService.issueParticipantToken(
                "call-room-15",
                "parent-1-room-15",
                "Parent",
                java.time.Duration.ofSeconds(3600)
        )).thenReturn("reissued-parent-token");

        CallRoomLiveKitTokenResponse response = service.issueLiveKitToken(1, 15);

        assertThat(response.callRoomId()).isEqualTo(15);
        assertThat(response.livekitToken()).isEqualTo("reissued-parent-token");
        assertThat(response.livekitUrl()).isEqualTo("wss://livekit.example.com");
        assertThat(response.participantRole()).isEqualTo(ParticipantRole.PARENT);
        assertThat(response.expiresAt()).isEqualTo(NOW.plusSeconds(3600));
        assertThat(response.startedAt()).isNull();
        assertThat(response.endedAt()).isNull();
        assertThat(response.elapsedSeconds()).isZero();
        assertThat(response.serverNow()).isEqualTo(NOW);
    }

    @Test
    void reconnectsLatestJoinableRoomWithoutCreatingAnotherRoom() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findJoinableRoomsForParentAndChildForUpdate(
                3,
                1,
                List.of(RoomStatus.WAITING, RoomStatus.ACTIVE)
        )).thenReturn(List.of(callRoom));
        when(redisService.findActiveCallRoomId(3)).thenReturn(Optional.of(15));
        when(redisService.findInviteTokenByCallRoom(15)).thenReturn(Optional.empty());
        when(objectMapper.writeValueAsString(any())).thenReturn("{\"callRoomId\":15}");
        when(liveKitTokenService.issueParticipantToken(
                "call-room-15",
                "parent-1-room-15",
                "Parent",
                java.time.Duration.ofSeconds(3600)
        )).thenReturn("reconnected-parent-token");

        CallRoomCreateResponse response = service.reconnectCallRoom(1, 3);

        assertThat(response.callRoomId()).isEqualTo(15);
        assertThat(response.roomStatus()).isEqualTo(RoomStatus.ACTIVE);
        assertThat(response.livekitToken()).isEqualTo("reconnected-parent-token");
        assertThat(response.startedAt()).isEqualTo(NOW);
        assertThat(response.endedAt()).isNull();
        assertThat(response.elapsedSeconds()).isZero();
        assertThat(response.serverNow()).isEqualTo(NOW);
        verify(callRoomRepository, org.mockito.Mockito.never()).saveAndFlush(any());
        verify(redisService).cancelReconnectionTermination(15);
        verify(redisService).saveInviteTokenForCallRoom(eq(15), eq(response.inviteToken()));
    }

    @Test
    void allowsOriginalInviteToRejoinWhenRedisParticipantIsStale() throws Exception {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        when(redisService.findInvite("invite-token")).thenReturn(Optional.of("invite-payload"));
        when(objectMapper.readValue("invite-payload", CallRoomService.InvitePayload.class))
                .thenReturn(new CallRoomService.InvitePayload(15, 3, NOW.plusSeconds(600)));
        when(callRoomRepository.findByIdAndChild_IdForUpdate(15, 3)).thenReturn(Optional.of(callRoom));
        when(redisService.isParticipantPresent(15, "child-3-room-15")).thenReturn(true);
        when(liveKitRoomStateService.isParticipantPresent(15, "child-3-room-15"))
                .thenReturn(Optional.of(false));
        when(objectMapper.writeValueAsString(any())).thenReturn("guest-session-payload");
        when(liveKitTokenService.issueParticipantToken(
                "call-room-15",
                "child-3-room-15",
                "Child",
                java.time.Duration.ofSeconds(3600)
        )).thenReturn("reconnected-child-token");

        ChildJoinResponse response = service.joinCallRoom("invite-token");

        assertThat(response.callRoomId()).isEqualTo(15);
        assertThat(response.livekitToken()).isEqualTo("reconnected-child-token");
        assertThat(response.startedAt()).isEqualTo(NOW);
        assertThat(response.elapsedSeconds()).isZero();
        assertThat(response.serverNow()).isEqualTo(NOW);
        verify(redisService).markParticipantLeft(15, "child-3-room-15");
        verify(redisService).markParticipantJoined(15, "child-3-room-15");
    }

    @Test
    void issuesChildTokenAgainForValidGuestSessionWithoutRotatingSession() throws Exception {
        Child child = saveChild(3, saveParent(1, "Parent"), "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        String guestSessionToken = "guest-session-token";
        String payload = "guest-session-payload";
        CallRoomService.GuestSessionPayload guestSession = new CallRoomService.GuestSessionPayload(15, 3, NOW.plusSeconds(3600));

        when(redisService.findGuestSession(guestSessionToken)).thenReturn(Optional.of(payload));
        when(objectMapper.readValue(payload, CallRoomService.GuestSessionPayload.class)).thenReturn(guestSession);
        when(callRoomRepository.findByIdAndChild_Id(15, 3)).thenReturn(Optional.of(callRoom));
        when(liveKitTokenService.issueParticipantToken(
                "call-room-15",
                "child-3-room-15",
                "Child",
                java.time.Duration.ofSeconds(3600)
        )).thenReturn("reissued-child-token");

        CallRoomLiveKitTokenResponse response = service.issueGuestLiveKitToken(guestSessionToken);

        assertThat(response.callRoomId()).isEqualTo(15);
        assertThat(response.livekitToken()).isEqualTo("reissued-child-token");
        assertThat(response.livekitUrl()).isEqualTo("wss://livekit.example.com");
        assertThat(response.participantRole()).isEqualTo(ParticipantRole.CHILD);
        assertThat(response.expiresAt()).isEqualTo(NOW.plusSeconds(3600));
        verify(redisService).findGuestSession(guestSessionToken);
        verify(redisService, org.mockito.Mockito.never()).deleteGuestSession(guestSessionToken);
    }

    @Test
    void rejectsMissingOrExpiredGuestSession() throws Exception {
        when(redisService.findGuestSession("missing-token")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.issueGuestLiveKitToken("missing-token"))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_GUEST_SESSION);

        String expiredToken = "expired-token";
        String payload = "expired-payload";
        when(redisService.findGuestSession(expiredToken)).thenReturn(Optional.of(payload));
        when(objectMapper.readValue(payload, CallRoomService.GuestSessionPayload.class))
                .thenReturn(new CallRoomService.GuestSessionPayload(15, 3, NOW.minusSeconds(1)));

        assertThatThrownBy(() -> service.issueGuestLiveKitToken(expiredToken))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_GUEST_SESSION);
        verify(redisService).deleteGuestSession(expiredToken);
    }

    @Test
    void rejectsGuestSessionWhenRoomBindingOrRoomStatusIsInvalid() throws Exception {
        String token = "guest-session-token";
        String payload = "guest-session-payload";
        CallRoomService.GuestSessionPayload guestSession = new CallRoomService.GuestSessionPayload(15, 3, NOW.plusSeconds(3600));
        when(redisService.findGuestSession(token)).thenReturn(Optional.of(payload));
        when(objectMapper.readValue(payload, CallRoomService.GuestSessionPayload.class)).thenReturn(guestSession);
        when(callRoomRepository.findByIdAndChild_Id(15, 3)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.issueGuestLiveKitToken(token))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_GUEST_SESSION);

        Child child = saveChild(3, saveParent(1, "Parent"), "Child");
        CallRoom endedRoom = saveCallRoom(15, child);
        endedRoom.end(NOW);
        when(callRoomRepository.findByIdAndChild_Id(15, 3)).thenReturn(Optional.of(endedRoom));

        assertThatThrownBy(() -> service.issueGuestLiveKitToken(token))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_STATUS_TRANSITION);
    }

    @Test
    void rejectsTokenIssueForEndedRoom() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.end(NOW);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.of(callRoom));

        assertThatThrownBy(() -> service.issueLiveKitToken(1, 15))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_STATUS_TRANSITION);
    }

    @Test
    void endsOwnedRoomAndReleasesChildLock() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1)).thenReturn(Optional.of(callRoom));

        CallRoomStatusResponse response = service.endCallRoom(1, 15);

        assertThat(response.roomStatus()).isEqualTo(RoomStatus.ENDED);
        assertThat(response.startedAt()).isEqualTo(NOW);
        assertThat(response.endedAt()).isEqualTo(NOW);
        assertThat(response.elapsedSeconds()).isZero();
        assertThat(response.serverNow()).isEqualTo(NOW);
        verify(redisService).releaseChildLock(3, 15);
        verify(eventPublisher).publishEvent(new CallRoomEndedEvent(
                15,
                3,
                CallRoomEndedEvent.EndSource.PARENT_REQUEST
        ));
    }

    @Test
    void doesNotRequestPostCallAnalysisWhenWaitingRoomEnds() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1)).thenReturn(Optional.of(callRoom));

        service.endCallRoom(1, 15);

        verifyNoInteractions(eventPublisher);
    }

    @Test
    void rejectsCreatingSecondRoomForSameChildWhenLockIsHeld() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(childRepository.findByIdAndParent_Id(3, 1)).thenReturn(Optional.of(child));
        org.mockito.Mockito.doThrow(new BusinessException(ErrorCode.CHILD_ALREADY_IN_CALL))
                .when(redisService).acquireChildLockOrThrow(eq(3), any(String.class));

        assertThatThrownBy(() -> service.createCallRoom(1, new CallRoomCreateRequest(3)))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.CHILD_ALREADY_IN_CALL);
    }

    @Test
    void retriesWaitingRoomByCancellingPreviousRoomAndIssuingFreshInvite() throws Exception {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom previousRoom = saveCallRoom(15, child);
        CallRoom replacementRoom = saveCallRoom(16, child);

        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1))
                .thenReturn(Optional.of(previousRoom));
        when(callRoomRepository.findJoinableRoomsForUpdate(
                3,
                15,
                List.of(RoomStatus.WAITING, RoomStatus.ACTIVE)
        )).thenReturn(List.of());
        when(redisService.replaceChildLockForRetry(eq(3), eq(15), anyString())).thenReturn(true);
        when(callRoomRepository.saveAndFlush(any(CallRoom.class))).thenReturn(replacementRoom);
        when(objectMapper.writeValueAsString(any())).thenReturn("{\"callRoomId\":16}");
        when(liveKitTokenService.issueParticipantToken(
                "call-room-16",
                "parent-1-room-16",
                "Parent",
                java.time.Duration.ofSeconds(3600)
        )).thenReturn("replacement-parent-token");

        CallRoomCreateResponse response = service.retryCallRoom(1, 15);

        assertThat(previousRoom.getRoomStatus()).isEqualTo(RoomStatus.CANCELLED);
        assertThat(response.callRoomId()).isEqualTo(16);
        assertThat(response.childId()).isEqualTo(3);
        assertThat(response.roomStatus()).isEqualTo(RoomStatus.WAITING);
        assertThat(response.livekitToken()).isEqualTo("replacement-parent-token");
        verify(redisService).bindChildLockToCallRoom(3, 16);
    }

    @Test
    void rejectsRetryWhenPreviousRoomIsActive() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom activeRoom = saveCallRoom(15, child);
        activeRoom.activate(NOW);

        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1))
                .thenReturn(Optional.of(activeRoom));

        assertThatThrownBy(() -> service.retryCallRoom(1, 15))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.CHILD_ALREADY_IN_CALL);
        verifyNoInteractions(redisService);
    }

    @Test
    void rejectsRetryWhenAnotherJoinableRoomExistsForTheChild() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom previousRoom = saveCallRoom(15, child);
        CallRoom anotherRoom = saveCallRoom(16, child);

        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1))
                .thenReturn(Optional.of(previousRoom));
        when(callRoomRepository.findJoinableRoomsForUpdate(
                3,
                15,
                List.of(RoomStatus.WAITING, RoomStatus.ACTIVE)
        )).thenReturn(List.of(anotherRoom));

        assertThatThrownBy(() -> service.retryCallRoom(1, 15))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.CHILD_ALREADY_IN_CALL);
        verifyNoInteractions(redisService);
    }

    @Test
    void savesCanvasSnapshotForOwnedJoinableRoom() throws Exception {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.of(callRoom));
        when(objectMapper.writeValueAsString(any())).thenReturn("{\"callRoomId\":15,\"version\":2}");
        when(redisService.saveCanvasSnapshotIfVersionNewer(15, 2, "{\"callRoomId\":15,\"version\":2}"))
                .thenReturn(true);

        CanvasSnapshotSaveResponse response = service.saveCanvasSnapshot(
                1,
                15,
                new CanvasSnapshotRequest(
                        2,
                        1024,
                        768,
                        List.of(Map.of("type", "path", "strokeId", "stroke-1"))
                )
        );

        assertThat(response.callRoomId()).isEqualTo(15);
        assertThat(response.version()).isEqualTo(2);
        assertThat(response.savedAt()).isEqualTo(NOW);
        verify(redisService).saveCanvasSnapshotIfVersionNewer(15, 2, "{\"callRoomId\":15,\"version\":2}");
    }

    @Test
    void rejectsCanvasSnapshotSaveForEndedRoom() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.end(NOW);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.of(callRoom));

        assertThatThrownBy(() -> service.saveCanvasSnapshot(
                1,
                15,
                new CanvasSnapshotRequest(2, 1024, 768, List.of())
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_STATUS_TRANSITION);
    }

    @Test
    void rejectsStaleCanvasSnapshotVersion() throws Exception {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.of(callRoom));
        when(objectMapper.writeValueAsString(any())).thenReturn("{\"callRoomId\":15,\"version\":2}");
        when(redisService.saveCanvasSnapshotIfVersionNewer(15, 2, "{\"callRoomId\":15,\"version\":2}"))
                .thenReturn(false);

        assertThatThrownBy(() -> service.saveCanvasSnapshot(
                1,
                15,
                new CanvasSnapshotRequest(2, 1024, 768, List.of())
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.CANVAS_SNAPSHOT_VERSION_CONFLICT);
    }

    @Test
    void getsCanvasSnapshotForOwnedRoom() throws Exception {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        CanvasSnapshotResponse snapshot = new CanvasSnapshotResponse(
                15,
                2,
                1024,
                768,
                List.of(Map.of("type", "path", "strokeId", "stroke-1")),
                NOW
        );
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.of(callRoom));
        when(redisService.findCanvasSnapshot(15)).thenReturn(Optional.of("{\"callRoomId\":15,\"version\":2}"));
        when(objectMapper.readValue(anyString(), eq(CanvasSnapshotResponse.class))).thenReturn(snapshot);

        Optional<CanvasSnapshotResponse> response = service.getCanvasSnapshot(1, 15);

        assertThat(response).contains(snapshot);
    }

    @Test
    void returnsEmptyWhenCanvasSnapshotDoesNotExistForOwnedRoom() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.of(callRoom));
        when(redisService.findCanvasSnapshot(15)).thenReturn(Optional.empty());

        Optional<CanvasSnapshotResponse> response = service.getCanvasSnapshot(1, 15);

        assertThat(response).isEmpty();
    }

    @Test
    void issuesDrawingUploadUrlForOwnedUploadableRoom() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW.minusSeconds(60));
        DrawingUploadUrlRequest request = new DrawingUploadUrlRequest("drawing.png", "image/png", 1024L);
        DrawingUploadUrlResponse uploadUrl = new DrawingUploadUrlResponse(
                "https://s3.example.com/upload",
                "drawings/final/parents/1/children/3/call-rooms/15/test.png",
                "PUT",
                Map.of("Content-Type", "image/png"),
                300
        );
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.of(callRoom));
        when(drawingStorageService.issueUploadUrl(1, 3, 15, request)).thenReturn(uploadUrl);

        DrawingUploadUrlResponse response = service.issueDrawingUploadUrl(1, 15, request);

        assertThat(response).isEqualTo(uploadUrl);
        verify(drawingStorageService).issueUploadUrl(1, 3, 15, request);
    }

    @Test
    void rejectsDrawingUploadUrlForCancelledRoom() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.cancel(NOW);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.of(callRoom));

        assertThatThrownBy(() -> service.issueDrawingUploadUrl(
                1,
                15,
                new DrawingUploadUrlRequest("drawing.png", "image/png", 1024L)
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_STATUS_TRANSITION);
        verifyNoInteractions(drawingStorageService);
    }

    @Test
    void rejectsDrawingUploadUrlForEndedRoomShorterThanOneMinute() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW.minusSeconds(59));
        callRoom.end(NOW);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.of(callRoom));

        assertThatThrownBy(() -> service.issueDrawingUploadUrl(
                1,
                15,
                new DrawingUploadUrlRequest("drawing.png", "image/png", 1024L)
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.CALL_TOO_SHORT);
        verifyNoInteractions(drawingStorageService);
    }

    @Test
    void rejectsDrawingUploadUrlForActiveRoomShorterThanOneMinute() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW.minusSeconds(59));
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_Id(15, 1)).thenReturn(Optional.of(callRoom));

        assertThatThrownBy(() -> service.issueDrawingUploadUrl(
                1,
                15,
                new DrawingUploadUrlRequest("drawing.png", "image/png", 1024L)
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.CALL_TOO_SHORT);
        verifyNoInteractions(drawingStorageService);
    }

    @Test
    void confirmsFinalDrawingForEndedOwnedRoomAndCreatesDiary() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW.minusSeconds(60));
        callRoom.end(NOW);
        String objectKey = "drawings/final/parents/1/children/3/call-rooms/15/"
                + "550e8400-e29b-41d4-a716-446655440000.png";
        ConfirmDrawingRequest request = new ConfirmDrawingRequest(objectKey, "image/png");
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1)).thenReturn(Optional.of(callRoom));
        when(diaryRepository.findByCallRoom_IdForUpdate(15)).thenReturn(Optional.empty());
        when(diaryRepository.save(any(Diary.class))).thenAnswer(invocation -> {
            Diary savedDiary = invocation.getArgument(0);
            ReflectionTestUtils.setField(savedDiary, "id", 25);
            return savedDiary;
        });
        when(drawingStorageService.issueDownloadUrl(objectKey)).thenReturn("https://s3.example.com/drawing.png");

        DrawingResponse response = service.confirmDrawing(1, 15, request);

        assertThat(response.diaryId()).isEqualTo(25);
        assertThat(response.callRoomId()).isEqualTo(15);
        assertThat(response.childId()).isEqualTo(3);
        assertThat(response.diaryDate()).isEqualTo(java.time.LocalDate.of(2026, 7, 29));
        assertThat(response.drawingObjectKey()).isEqualTo(objectKey);
        assertThat(response.drawingUrl()).isEqualTo("https://s3.example.com/drawing.png");
        assertThat(response.confirmedAt()).isEqualTo(NOW);
        verify(drawingStorageService).validateFinalDrawingObjectKey(1, 3, 15, objectKey, "image/png");
        verify(diaryRepository).save(any(Diary.class));
    }

    @Test
    void confirmsFinalDrawingForActiveOwnedRoom() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW.minusSeconds(60));
        String objectKey = "drawings/final/parents/1/children/3/call-rooms/15/"
                + "550e8400-e29b-41d4-a716-446655440000.png";
        ConfirmDrawingRequest request = new ConfirmDrawingRequest(objectKey, "image/png");
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1)).thenReturn(Optional.of(callRoom));
        when(diaryRepository.findByCallRoom_IdForUpdate(15)).thenReturn(Optional.empty());
        when(drawingStorageService.issueDownloadUrl(objectKey)).thenReturn("https://s3.example.com/drawing.png");

        DrawingResponse response = service.confirmDrawing(1, 15, request);

        assertThat(response.callRoomId()).isEqualTo(15);
        verify(diaryRepository).save(any(Diary.class));
    }

    @Test
    void rejectsFinalDrawingConfirmForCancelledRoom() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.cancel(NOW);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1)).thenReturn(Optional.of(callRoom));

        assertThatThrownBy(() -> service.confirmDrawing(
                1,
                15,
                new ConfirmDrawingRequest(
                        "drawings/final/parents/1/children/3/call-rooms/15/"
                                + "550e8400-e29b-41d4-a716-446655440000.png",
                        "image/png"
                )
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_STATUS_TRANSITION);
        verifyNoInteractions(drawingStorageService);
    }

    @Test
    void rejectsFinalDrawingConfirmWhenObjectKeyValidationFails() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW.minusSeconds(60));
        callRoom.end(NOW);
        String objectKey = "drawings/final/parents/99/children/3/call-rooms/15/"
                + "550e8400-e29b-41d4-a716-446655440000.png";
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1)).thenReturn(Optional.of(callRoom));
        doThrow(new BusinessException(ErrorCode.INVALID_REQUEST))
                .when(drawingStorageService).validateFinalDrawingObjectKey(1, 3, 15, objectKey, "image/png");

        assertThatThrownBy(() -> service.confirmDrawing(
                1,
                15,
                new ConfirmDrawingRequest(objectKey, "image/png")
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_REQUEST);
        verifyNoInteractions(diaryRepository);
    }

    @Test
    void rejectsFinalDrawingConfirmForEndedRoomShorterThanOneMinute() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW.minusSeconds(59));
        callRoom.end(NOW);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1)).thenReturn(Optional.of(callRoom));

        assertThatThrownBy(() -> service.confirmDrawing(
                1,
                15,
                new ConfirmDrawingRequest(
                        "drawings/final/parents/1/children/3/call-rooms/15/"
                                + "550e8400-e29b-41d4-a716-446655440000.png",
                        "image/png"
                )
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.CALL_TOO_SHORT);
        verifyNoInteractions(drawingStorageService, diaryRepository);
    }

    @Test
    void rejectsFinalDrawingConfirmForActiveRoomBeforeOneMinute() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW.minusSeconds(59));
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1)).thenReturn(Optional.of(callRoom));

        assertThatThrownBy(() -> service.confirmDrawing(
                1,
                15,
                new ConfirmDrawingRequest(
                        "drawings/final/parents/1/children/3/call-rooms/15/"
                                + "550e8400-e29b-41d4-a716-446655440000.png",
                        "image/png"
                )
        ))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.CALL_TOO_SHORT);
        verifyNoInteractions(drawingStorageService, diaryRepository);
    }

    @Test
    void keepsRoomWaitingWhenParentJoinsLiveKit() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));

        service.synchronizeParticipantJoined(15, "parent-1-room-15");

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.WAITING);
        assertThat(callRoom.getStartedAt()).isNull();
        verifyNoInteractions(eventPublisher);
        verify(redisService).cancelReconnectionTermination(15);
        verify(redisService).markParticipantJoined(15, "parent-1-room-15");
    }

    @Test
    void activatesRoomWhenChildJoinsLiveKit() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));

        service.synchronizeParticipantJoined(15, "child-3-room-15");

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ACTIVE);
        assertThat(callRoom.getStartedAt()).isEqualTo(NOW);
        verify(callRoomRepository).save(callRoom);
        verify(redisService).cancelReconnectionTermination(15);
        verify(redisService).markParticipantJoined(15, "child-3-room-15");
    }

    @Test
    void delaysRoomFinishWhenLiveKitRoomEnds() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));

        service.synchronizeRoomFinished(15);

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ACTIVE);
        assertThat(callRoom.getEndedAt()).isNull();
        verify(redisService).scheduleReconnectionTermination(15, NOW.plusSeconds(45));
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void schedulesGraceForAnOrphanedActiveRoomAndClearsStaleParticipants() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));
        when(redisService.hasPendingReconnectionTermination(15)).thenReturn(false);

        service.scheduleOrphanedActiveRoomTermination(15);

        verify(redisService).clearParticipants(15);
        verify(redisService).scheduleReconnectionTermination(15, NOW.plusSeconds(45));
        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ACTIVE);
    }

    @Test
    void finishesRoomAfterReconnectionGraceExpires() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));
        when(redisService.hasPendingReconnectionTermination(15)).thenReturn(true);
        when(redisService.isReconnectionTerminationExpired(15, NOW)).thenReturn(true);

        service.finishExpiredReconnectionGrace(15);

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ENDED);
        assertThat(callRoom.getEndedAt()).isEqualTo(NOW);
        verify(callRoomRepository).save(callRoom);
        verify(redisService).releaseChildLock(3, 15);
        verify(redisService).clearParticipants(15);
        verify(redisService).cancelReconnectionTermination(15);
        verify(eventPublisher).publishEvent(new CallRoomEndedEvent(
                15,
                3,
                CallRoomEndedEvent.EndSource.RECONNECTION_GRACE_EXPIRY
        ));
    }

    @Test
    void doesNotPublishDuplicateEndEventWhenExplicitEndAndGraceFinalizerRace() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        when(parentRepository.findById(1)).thenReturn(Optional.of(parent));
        when(callRoomRepository.findByIdAndChild_Parent_IdForUpdate(15, 1)).thenReturn(Optional.of(callRoom));
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));
        when(redisService.hasPendingReconnectionTermination(15)).thenReturn(true);
        when(redisService.isReconnectionTerminationExpired(15, NOW)).thenReturn(true);

        service.endCallRoom(1, 15);
        service.finishExpiredReconnectionGrace(15);

        verify(eventPublisher, times(1)).publishEvent(new CallRoomEndedEvent(
                15,
                3,
                CallRoomEndedEvent.EndSource.PARENT_REQUEST
        ));
    }

    @Test
    void doesNotScheduleGraceWhenStaleParticipantLeftStillHasObservedParticipant() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));
        when(redisService.hasParticipants(15)).thenReturn(true);

        service.synchronizeParticipantLeft(15, "child-3-room-15", 0);

        verify(redisService).markParticipantLeft(15, "child-3-room-15");
        verify(redisService, org.mockito.Mockito.never())
                .scheduleReconnectionTermination(any(), any());
    }

    @Test
    void doesNotEndRoomWhenAnotherParticipantRemainsAfterLeave() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));

        service.synchronizeParticipantLeft(15, "child-3-room-15", 1);

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ACTIVE);
        verify(redisService).markParticipantLeft(15, "child-3-room-15");
    }

    @Test
    void reconnectsWaitingRoomBeforeGraceExpiresWithoutActivatingIt() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));
        when(redisService.hasParticipants(15)).thenReturn(false);

        service.synchronizeParticipantLeft(15, "parent-1-room-15", 0);
        service.synchronizeParticipantJoined(15, "parent-1-room-15");

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.WAITING);
        assertThat(callRoom.getStartedAt()).isNull();
        verify(redisService).scheduleReconnectionTermination(15, NOW.plusSeconds(45));
        verify(redisService).cancelReconnectionTermination(15);
        verify(redisService).markParticipantJoined(15, "parent-1-room-15");
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void reconnectsActiveRoomBeforeGraceExpiresWithoutEndingIt() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));
        when(redisService.hasParticipants(15)).thenReturn(false);

        service.synchronizeParticipantLeft(15, "child-3-room-15", 0);
        service.synchronizeParticipantJoined(15, "child-3-room-15");

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ACTIVE);
        assertThat(callRoom.getStartedAt()).isEqualTo(NOW);
        assertThat(callRoom.getEndedAt()).isNull();
        verify(redisService).scheduleReconnectionTermination(15, NOW.plusSeconds(45));
        verify(redisService).cancelReconnectionTermination(15);
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void duplicateRoomFinishedWebhookAfterReconnectDoesNotEndActiveRoom() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.activate(NOW);
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));
        when(redisService.hasPendingReconnectionTermination(15)).thenReturn(false);

        service.synchronizeRoomFinished(15);
        service.synchronizeRoomFinished(15);
        service.synchronizeParticipantJoined(15, "child-3-room-15");
        service.finishExpiredReconnectionGrace(15);

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ACTIVE);
        assertThat(callRoom.getEndedAt()).isNull();
        verify(redisService, org.mockito.Mockito.times(2))
                .scheduleReconnectionTermination(15, NOW.plusSeconds(45));
        verify(redisService, org.mockito.Mockito.times(2)).cancelReconnectionTermination(15);
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void reconnectAfterEndedRoomDoesNotResurrectRoomOrUpdateParticipants() {
        Parent parent = saveParent(1, "Parent");
        Child child = saveChild(3, parent, "Child");
        CallRoom callRoom = saveCallRoom(15, child);
        callRoom.end(NOW);
        when(callRoomRepository.findByIdForUpdate(15)).thenReturn(Optional.of(callRoom));

        service.synchronizeParticipantJoined(15, "child-3-room-15");

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ENDED);
        assertThat(callRoom.getEndedAt()).isEqualTo(NOW);
        verifyNoInteractions(redisService, eventPublisher);
    }

    private Parent saveParent(Integer id, String name) {
        Parent parent = Parent.create(name);
        ReflectionTestUtils.setField(parent, "id", id);
        return parent;
    }

    private Child saveChild(Integer id, Parent parent, String name) {
        Child child = Child.create(parent, name, java.time.LocalDate.of(2020, 1, 1), null, null);
        ReflectionTestUtils.setField(child, "id", id);
        return child;
    }

    private CallRoom saveCallRoom(Integer id, Child child) {
        CallRoom callRoom = CallRoom.create(child);
        ReflectionTestUtils.setField(callRoom, "id", id);
        return callRoom;
    }
}
