package com.callmebaby.callroom.service;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.callmebaby.callroom.config.CallRoomProperties;
import com.callmebaby.callroom.dto.CallInviteResponse;
import com.callmebaby.callroom.dto.CallRoomCreateRequest;
import com.callmebaby.callroom.dto.CallRoomCreateResponse;
import com.callmebaby.callroom.dto.CallRoomLiveKitTokenResponse;
import com.callmebaby.callroom.dto.CallRoomResponse;
import com.callmebaby.callroom.dto.CallRoomStatusResponse;
import com.callmebaby.callroom.dto.CanvasSnapshotRequest;
import com.callmebaby.callroom.dto.CanvasSnapshotResponse;
import com.callmebaby.callroom.dto.CanvasSnapshotSaveResponse;
import com.callmebaby.callroom.dto.ChildJoinResponse;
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
import com.callmebaby.integration.livekit.service.LiveKitTokenService;
import com.callmebaby.integration.livekit.service.LiveKitRoomStateService;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@Service
public class CallRoomService {
    private static final int TOKEN_BYTES = 32;

    private final CallRoomRepository callRoomRepository;
    private final DiaryRepository diaryRepository;
    private final ChildRepository childRepository;
    private final ParentRepository parentRepository;
    private final CallRoomRedisService redisService;
    private final CallRoomNamingPolicy namingPolicy;
    private final CallRoomProperties properties;
    private final LiveKitProperties liveKitProperties;
    private final LiveKitTokenService liveKitTokenService;
    private final LiveKitRoomStateService liveKitRoomStateService;
    private final DrawingStorageService drawingStorageService;
    private final ObjectMapper objectMapper;
    private final ApplicationEventPublisher eventPublisher;
    private final SecureRandom secureRandom;
    private final Clock clock;

    @Autowired
    public CallRoomService(
            CallRoomRepository callRoomRepository,
            DiaryRepository diaryRepository,
            ChildRepository childRepository,
            ParentRepository parentRepository,
            CallRoomRedisService redisService,
            CallRoomNamingPolicy namingPolicy,
            CallRoomProperties properties,
            LiveKitProperties liveKitProperties,
            LiveKitTokenService liveKitTokenService,
            LiveKitRoomStateService liveKitRoomStateService,
            DrawingStorageService drawingStorageService,
            ObjectMapper objectMapper,
            ApplicationEventPublisher eventPublisher
    ) {
        this(
                callRoomRepository,
                diaryRepository,
                childRepository,
                parentRepository,
                redisService,
                namingPolicy,
                properties,
                liveKitProperties,
                liveKitTokenService,
                liveKitRoomStateService,
                drawingStorageService,
                objectMapper,
                eventPublisher,
                new SecureRandom(),
                Clock.systemUTC()
        );
    }

    CallRoomService(
            CallRoomRepository callRoomRepository,
            DiaryRepository diaryRepository,
            ChildRepository childRepository,
            ParentRepository parentRepository,
            CallRoomRedisService redisService,
            CallRoomNamingPolicy namingPolicy,
            CallRoomProperties properties,
            LiveKitProperties liveKitProperties,
            LiveKitTokenService liveKitTokenService,
            LiveKitRoomStateService liveKitRoomStateService,
            DrawingStorageService drawingStorageService,
            ObjectMapper objectMapper,
            ApplicationEventPublisher eventPublisher,
            SecureRandom secureRandom,
            Clock clock
    ) {
        this.callRoomRepository = callRoomRepository;
        this.diaryRepository = diaryRepository;
        this.childRepository = childRepository;
        this.parentRepository = parentRepository;
        this.redisService = redisService;
        this.namingPolicy = namingPolicy;
        this.properties = properties;
        this.liveKitProperties = liveKitProperties;
        this.liveKitTokenService = liveKitTokenService;
        this.liveKitRoomStateService = liveKitRoomStateService;
        this.drawingStorageService = drawingStorageService;
        this.objectMapper = objectMapper;
        this.eventPublisher = eventPublisher;
        this.secureRandom = secureRandom;
        this.clock = clock;
    }

    /**
     * Compatibility constructor for focused unit tests that do not exercise
     * LiveKit server-side participant reconciliation.
     */
    CallRoomService(
            CallRoomRepository callRoomRepository,
            DiaryRepository diaryRepository,
            ChildRepository childRepository,
            ParentRepository parentRepository,
            CallRoomRedisService redisService,
            CallRoomNamingPolicy namingPolicy,
            CallRoomProperties properties,
            LiveKitProperties liveKitProperties,
            LiveKitTokenService liveKitTokenService,
            DrawingStorageService drawingStorageService,
            ObjectMapper objectMapper,
            ApplicationEventPublisher eventPublisher,
            SecureRandom secureRandom,
            Clock clock
    ) {
        this(
                callRoomRepository,
                diaryRepository,
                childRepository,
                parentRepository,
                redisService,
                namingPolicy,
                properties,
                liveKitProperties,
                liveKitTokenService,
                null,
                drawingStorageService,
                objectMapper,
                eventPublisher,
                secureRandom,
                clock
        );
    }

    @Transactional
    public CallRoomCreateResponse createCallRoom(Integer parentId, CallRoomCreateRequest request) {
        Parent parent = findActiveParent(parentId);
        Child child = childRepository.findByIdAndParent_Id(request.childId(), parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));

        String creationLockValue = "create-" + UUID.randomUUID();
        redisService.acquireChildLockOrThrow(child.getId(), creationLockValue);

        return createCallRoomWithLock(parent, child, creationLockValue);
    }

    @Transactional
    public CallRoomCreateResponse retryCallRoom(Integer parentId, Integer callRoomId) {
        Parent parent = findActiveParent(parentId);
        CallRoom previousRoom = callRoomRepository.findByIdAndChild_Parent_IdForUpdate(callRoomId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));

        if (previousRoom.getRoomStatus() == RoomStatus.ACTIVE) {
            throw new BusinessException(ErrorCode.CHILD_ALREADY_IN_CALL);
        }
        if (!isRetryable(previousRoom.getRoomStatus())) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        List<CallRoom> otherJoinableRooms = callRoomRepository.findJoinableRoomsForUpdate(
                previousRoom.getChild().getId(),
                previousRoom.getId(),
                List.of(RoomStatus.WAITING, RoomStatus.ACTIVE)
        );
        if (!otherJoinableRooms.isEmpty()) {
            throw new BusinessException(ErrorCode.CHILD_ALREADY_IN_CALL);
        }

        String retryLockValue = "retry-" + UUID.randomUUID();
        boolean lockReplaced = redisService.replaceChildLockForRetry(
                previousRoom.getChild().getId(),
                previousRoom.getId(),
                retryLockValue
        );
        if (!lockReplaced) {
            throw new BusinessException(ErrorCode.CHILD_ALREADY_IN_CALL);
        }

        if (previousRoom.getRoomStatus() == RoomStatus.WAITING) {
            previousRoom.cancel(now());
            callRoomRepository.save(previousRoom);
        }

        return createCallRoomWithLock(parent, previousRoom.getChild(), retryLockValue);
    }

    private CallRoomCreateResponse createCallRoomWithLock(
            Parent parent,
            Child child,
            String lockValue
    ) {

        Integer callRoomId = null;
        try {
            CallRoom callRoom = callRoomRepository.saveAndFlush(CallRoom.create(child));
            callRoomId = callRoom.getId();
            redisService.bindChildLockToCallRoom(child.getId(), callRoomId);

            String inviteToken = generateToken();
            Instant expiresAt = now().plus(properties.inviteTtl());
            redisService.saveInvite(
                    inviteToken,
                    serialize(new InvitePayload(callRoomId, child.getId(), expiresAt))
            );
            redisService.saveInviteTokenForCallRoom(callRoomId, inviteToken);

            String liveKitToken = issueToken(
                    callRoomId,
                    ParticipantRole.PARENT,
                    parent.getId(),
                    parent.getName()
            );
            Instant serverNow = now();
            return new CallRoomCreateResponse(
                    callRoomId,
                    child.getId(),
                    callRoom.getRoomStatus(),
                    inviteToken,
                    properties.inviteUri(inviteToken),
                    liveKitProperties.url(),
                    liveKitToken,
                    ParticipantRole.PARENT,
                    expiresAt,
                    callRoom.getStartedAt(),
                    callRoom.getEndedAt(),
                    elapsedSeconds(callRoom, serverNow),
                    serverNow
            );
        } catch (RuntimeException exception) {
            releaseLockAfterFailure(child.getId(), callRoomId, lockValue);
            throw exception;
        }
    }

    /**
     * Restores the latest WAITING/ACTIVE room for a parent and child instead
     * of creating a second room after a browser restart or abnormal exit.
     */
    @Transactional
    public CallRoomCreateResponse reconnectCallRoom(Integer parentId, Integer childId) {
        Parent parent = findActiveParent(parentId);
        CallRoom callRoom = callRoomRepository.findJoinableRoomsForParentAndChildForUpdate(
                        childId,
                        parentId,
                        List.of(RoomStatus.WAITING, RoomStatus.ACTIVE)
                ).stream()
                .findFirst()
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));

        String lockValue = redisService.findActiveCallRoomId(childId)
                .map(String::valueOf)
                .orElse(null);
        if (lockValue == null) {
            redisService.acquireChildLockOrThrow(childId, String.valueOf(callRoom.getId()));
        } else if (!lockValue.equals(String.valueOf(callRoom.getId()))) {
            throw new BusinessException(ErrorCode.CHILD_ALREADY_IN_CALL);
        }

        // A parent refresh/reconnect must cancel the pending abnormal-exit
        // finalizer before the room is reused. Otherwise the same room can be
        // returned successfully and still be ended by the old grace timer.
        redisService.cancelReconnectionTermination(callRoom.getId());

        InviteReference invite = findOrIssueInvite(callRoom);
        String liveKitToken = issueToken(
                callRoom.getId(),
                ParticipantRole.PARENT,
                parent.getId(),
                parent.getName()
        );
        Instant serverNow = now();
        return new CallRoomCreateResponse(
                callRoom.getId(),
                callRoom.getChild().getId(),
                callRoom.getRoomStatus(),
                invite.token(),
                properties.inviteUri(invite.token()),
                liveKitProperties.url(),
                liveKitToken,
                ParticipantRole.PARENT,
                serverNow.plus(properties.liveKitTokenTtl()),
                callRoom.getStartedAt(),
                callRoom.getEndedAt(),
                elapsedSeconds(callRoom, serverNow),
                serverNow
        );
    }

    @Transactional(readOnly = true)
    public CallRoomResponse getCallRoom(Integer parentId, Integer callRoomId) {
        findActiveParent(parentId);
        return CallRoomResponse.from(findOwnedCallRoom(parentId, callRoomId), now());
    }

    @Transactional(readOnly = true)
    public CallRoomLiveKitTokenResponse issueLiveKitToken(Integer parentId, Integer callRoomId) {
        Parent parent = findActiveParent(parentId);
        CallRoom callRoom = findOwnedCallRoom(parentId, callRoomId);
        if (!isJoinable(callRoom.getRoomStatus())) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        String liveKitToken = issueToken(
                callRoom.getId(),
                ParticipantRole.PARENT,
                parent.getId(),
                parent.getName()
        );
        Instant serverNow = now();
        return new CallRoomLiveKitTokenResponse(
                callRoom.getId(),
                liveKitToken,
                liveKitProperties.url(),
                ParticipantRole.PARENT,
                serverNow.plus(properties.liveKitTokenTtl()),
                callRoom.getStartedAt(),
                callRoom.getEndedAt(),
                elapsedSeconds(callRoom, serverNow),
                serverNow
        );
    }

    @Transactional(readOnly = true)
    public CallRoomLiveKitTokenResponse issueGuestLiveKitToken(String guestSessionToken) {
        GuestSessionPayload guestSession = findValidGuestSession(guestSessionToken);
        CallRoom callRoom = callRoomRepository.findByIdAndChild_Id(
                        guestSession.callRoomId(),
                        guestSession.childId()
                )
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_GUEST_SESSION));

        if (!isJoinable(callRoom.getRoomStatus())) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        Child child = callRoom.getChild();
        String liveKitToken = issueToken(
                callRoom.getId(),
                ParticipantRole.CHILD,
                child.getId(),
                child.getName()
        );
        Instant serverNow = now();
        return new CallRoomLiveKitTokenResponse(
                callRoom.getId(),
                liveKitToken,
                liveKitProperties.url(),
                ParticipantRole.CHILD,
                serverNow.plus(properties.liveKitTokenTtl()),
                callRoom.getStartedAt(),
                callRoom.getEndedAt(),
                elapsedSeconds(callRoom, serverNow),
                serverNow
        );
    }

    @Transactional(readOnly = true)
    public CallInviteResponse validateInvite(String inviteToken) {
        InvitePayload invite = findValidInvite(inviteToken);
        CallRoom callRoom = callRoomRepository.findByIdAndChild_Id(invite.callRoomId(), invite.childId())
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));

        if (isChildCurrentlyConnected(callRoom)) {
            throw new BusinessException(ErrorCode.CHILD_ALREADY_IN_CALL);
        }

        if (!isJoinable(callRoom.getRoomStatus())) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        Child child = callRoom.getChild();
        return new CallInviteResponse(
                true,
                callRoom.getId(),
                new CallRoomResponse.ChildSummary(child.getId(), child.getName(), child.getProfileImageKey()),
                callRoom.getRoomStatus(),
                invite.expiresAt()
        );
    }

    @Transactional
    public ChildJoinResponse joinCallRoom(String inviteToken) {
        InvitePayload invite = findValidInvite(inviteToken);
        CallRoom callRoom = callRoomRepository.findByIdAndChild_IdForUpdate(invite.callRoomId(), invite.childId())
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));

        if (isChildCurrentlyConnected(callRoom)) {
            throw new BusinessException(ErrorCode.CHILD_ALREADY_IN_CALL);
        }

        if (!isJoinable(callRoom.getRoomStatus())) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        boolean startedByChildJoin = callRoom.getRoomStatus() == RoomStatus.WAITING;
        Instant joinedAt = now();
        if (startedByChildJoin) {
            callRoom.activate(joinedAt);
            callRoomRepository.save(callRoom);
            publishCallRoomActivated(callRoom, CallRoomActivatedEvent.StartSource.CHILD_JOIN_REQUEST);
        }
        redisService.cancelReconnectionTermination(callRoom.getId());

        String guestSessionToken = generateToken();
        Instant expiresAt = joinedAt.plus(properties.guestSessionTtl());
        redisService.saveGuestSession(
                guestSessionToken,
                serialize(new GuestSessionPayload(callRoom.getId(), callRoom.getChild().getId(), expiresAt))
        );

        String liveKitToken = issueToken(
                callRoom.getId(),
                ParticipantRole.CHILD,
                callRoom.getChild().getId(),
                callRoom.getChild().getName()
        );
        redisService.markParticipantJoined(
                callRoom.getId(),
                namingPolicy.childIdentity(callRoom.getChild().getId(), callRoom.getId())
        );
        return new ChildJoinResponse(
                callRoom.getId(),
                guestSessionToken,
                liveKitToken,
                liveKitProperties.url(),
                ParticipantRole.CHILD,
                expiresAt,
                callRoom.getStartedAt(),
                callRoom.getEndedAt(),
                elapsedSeconds(callRoom, joinedAt),
                joinedAt
        );
    }

    @Transactional
    public CanvasSnapshotSaveResponse saveCanvasSnapshot(
            Integer parentId,
            Integer callRoomId,
            CanvasSnapshotRequest request
    ) {
        findActiveParent(parentId);
        CallRoom callRoom = findOwnedCallRoom(parentId, callRoomId);
        if (!isJoinable(callRoom.getRoomStatus())) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        Instant savedAt = now();
        CanvasSnapshotResponse payload = new CanvasSnapshotResponse(
                callRoom.getId(),
                request.version(),
                request.width(),
                request.height(),
                request.objects(),
                savedAt
        );
        boolean saved = redisService.saveCanvasSnapshotIfVersionNewer(
                callRoom.getId(),
                request.version(),
                serialize(payload)
        );
        if (!saved) {
            throw new BusinessException(ErrorCode.CANVAS_SNAPSHOT_VERSION_CONFLICT);
        }
        return new CanvasSnapshotSaveResponse(callRoom.getId(), request.version(), savedAt);
    }

    @Transactional(readOnly = true)
    public Optional<CanvasSnapshotResponse> getCanvasSnapshot(Integer parentId, Integer callRoomId) {
        findActiveParent(parentId);
        findOwnedCallRoom(parentId, callRoomId);
        return redisService.findCanvasSnapshot(callRoomId)
                .map(this::deserializeCanvasSnapshot);
    }

    @Transactional(readOnly = true)
    public DrawingUploadUrlResponse issueDrawingUploadUrl(
            Integer parentId,
            Integer callRoomId,
            DrawingUploadUrlRequest request
    ) {
        findActiveParent(parentId);
        CallRoom callRoom = findOwnedCallRoom(parentId, callRoomId);
        if (!isDrawingUploadAllowed(callRoom.getRoomStatus())) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }
        rejectShortEndedCall(callRoom, now());

        return drawingStorageService.issueUploadUrl(
                parentId,
                callRoom.getChild().getId(),
                callRoom.getId(),
                request
        );
    }

    @Transactional
    public DrawingResponse confirmDrawing(
            Integer parentId,
            Integer callRoomId,
            ConfirmDrawingRequest request
    ) {
        findActiveParent(parentId);
        CallRoom callRoom = findOwnedCallRoomForUpdate(parentId, callRoomId);
        if (!isDrawingUploadAllowed(callRoom.getRoomStatus())) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }
        rejectShortCall(callRoom, now());

        Integer childId = callRoom.getChild().getId();
        drawingStorageService.validateFinalDrawingObjectKey(
                parentId,
                childId,
                callRoom.getId(),
                request.objectKey(),
                request.contentType()
        );

        Instant confirmedAt = now();
        Diary diary = diaryRepository.findByCallRoom_IdForUpdate(callRoom.getId())
                .orElseGet(() -> Diary.create(callRoom, diaryDate(confirmedAt)));
        diary.updateDrawingObjectKey(request.objectKey());
        diaryRepository.save(diary);

        return new DrawingResponse(
                diary.getId(),
                callRoom.getId(),
                childId,
                diary.getDiaryDate(),
                request.objectKey(),
                drawingStorageService.issueDownloadUrl(request.objectKey()),
                confirmedAt
        );
    }

    @Transactional
    public CallRoomStatusResponse cancelCallRoom(Integer parentId, Integer callRoomId) {
        findActiveParent(parentId);
        CallRoom callRoom = findOwnedCallRoomForUpdate(parentId, callRoomId);
        callRoom.cancel(now());
        releaseChildLock(callRoom);
        redisService.cancelReconnectionTermination(callRoom.getId());
        redisService.clearParticipants(callRoom.getId());
        return toStatusResponse(callRoom);
    }

    @Transactional
    public CallRoomStatusResponse endCallRoom(Integer parentId, Integer callRoomId) {
        findActiveParent(parentId);
        CallRoom callRoom = findOwnedCallRoomForUpdate(parentId, callRoomId);
        boolean analyzeAfterEnd = callRoom.getRoomStatus() == RoomStatus.ACTIVE;
        callRoom.end(now());
        releaseChildLock(callRoom);
        redisService.cancelReconnectionTermination(callRoom.getId());
        redisService.clearParticipants(callRoom.getId());
        if (analyzeAfterEnd) {
            publishCallRoomEnded(callRoom, CallRoomEndedEvent.EndSource.PARENT_REQUEST);
        }
        return toStatusResponse(callRoom);
    }

    @Transactional
    public void synchronizeParticipantJoined(Integer callRoomId, String participantIdentity) {
        CallRoom callRoom = findCallRoomForWebhook(callRoomId);
        if (callRoom == null || isTerminal(callRoom.getRoomStatus())) {
            return;
        }

        // A participant joining again during the grace period cancels the pending end.
        redisService.cancelReconnectionTermination(callRoomId);

        if (callRoom.getRoomStatus() == RoomStatus.WAITING
                && isChildParticipant(callRoom, participantIdentity)) {
            callRoom.activate(now());
            callRoomRepository.save(callRoom);
            publishCallRoomActivated(callRoom, CallRoomActivatedEvent.StartSource.LIVEKIT_WEBHOOK);
        }
        redisService.markParticipantJoined(callRoomId, participantIdentity);
    }

    @Transactional
    public void synchronizeParticipantLeft(
            Integer callRoomId,
            String participantIdentity,
            int remainingParticipants
    ) {
        CallRoom callRoom = findCallRoomForWebhook(callRoomId);
        if (callRoom == null) {
            return;
        }

        redisService.markParticipantLeft(callRoomId, participantIdentity);
        // A duplicated or delayed participant_left can carry an old participant
        // count. Redis is the local source of truth for participants already
        // observed by the webhook consumer, so never start the grace timer while
        // another observed participant is still connected.
        if (remainingParticipants == 0 && !redisService.hasParticipants(callRoomId)) {
            scheduleReconnectionTermination(callRoom);
        }
    }

    @Transactional
    public void synchronizeRoomFinished(Integer callRoomId) {
        CallRoom callRoom = findCallRoomForWebhook(callRoomId);
        if (callRoom == null) {
            return;
        }

        scheduleReconnectionTermination(callRoom);
    }

    /**
     * Starts the same reconnect grace period used by LiveKit webhooks after
     * an external participant lookup confirmed that the room is empty.
     */
    @Transactional
    public void scheduleOrphanedActiveRoomTermination(Integer callRoomId) {
        CallRoom callRoom = findCallRoomForWebhook(callRoomId);
        if (callRoom == null || callRoom.getRoomStatus() != RoomStatus.ACTIVE) {
            return;
        }
        if (redisService.hasPendingReconnectionTermination(callRoomId)) {
            return;
        }

        // Webhook delivery can be lost, so the local participant set may be
        // stale. LiveKit was checked immediately before this method was
        // called; clear the stale snapshot and let a fresh join cancel grace.
        redisService.clearParticipants(callRoomId);
        scheduleReconnectionTermination(callRoom);
    }

    /**
     * Finalizes a room after the LiveKit disconnect grace period has expired.
     * The database row is locked before checking Redis so a reconnect webhook that
     * wins the row lock can cancel the pending termination safely.
     */
    @Transactional
    public void finishExpiredReconnectionGrace(Integer callRoomId) {
        CallRoom callRoom = findCallRoomForWebhook(callRoomId);
        if (callRoom == null) {
            redisService.cancelReconnectionTermination(callRoomId);
            return;
        }

        if (isTerminal(callRoom.getRoomStatus())) {
            redisService.cancelReconnectionTermination(callRoomId);
            return;
        }

        if (!redisService.hasPendingReconnectionTermination(callRoomId)) {
            // The per-room key can expire before the index set is cleaned up.
            redisService.cancelReconnectionTermination(callRoomId);
            return;
        }

        if (!redisService.isReconnectionTerminationExpired(callRoomId, now())) {
            return;
        }

        finishFromReconnectionGrace(callRoom);
        redisService.cancelReconnectionTermination(callRoomId);
    }

    private Parent findActiveParent(Integer parentId) {
        Parent parent = parentRepository.findById(parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (!parent.isAccountStatus()) {
            throw new BusinessException(ErrorCode.ACCOUNT_INACTIVE);
        }
        return parent;
    }

    private CallRoom findOwnedCallRoom(Integer parentId, Integer callRoomId) {
        return callRoomRepository.findByIdAndChild_Parent_Id(callRoomId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    private CallRoom findOwnedCallRoomForUpdate(Integer parentId, Integer callRoomId) {
        return callRoomRepository.findByIdAndChild_Parent_IdForUpdate(callRoomId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    private CallRoom findCallRoomForWebhook(Integer callRoomId) {
        return callRoomRepository.findByIdForUpdate(callRoomId).orElse(null);
    }

    private boolean isChildParticipant(CallRoom callRoom, String participantIdentity) {
        return namingPolicy.childIdentity(callRoom.getChild().getId(), callRoom.getId())
                .equals(participantIdentity);
    }

    private boolean isChildCurrentlyConnected(CallRoom callRoom) {
        if (callRoom.getRoomStatus() != RoomStatus.ACTIVE) {
            return false;
        }

        String identity = namingPolicy.childIdentity(callRoom.getChild().getId(), callRoom.getId());
        if (!redisService.isParticipantPresent(callRoom.getId(), identity)) {
            return false;
        }

        if (liveKitRoomStateService == null) {
            return true;
        }

        Optional<Boolean> liveKitAnswer = liveKitRoomStateService.isParticipantPresent(
                callRoom.getId(),
                identity
        );
        if (liveKitAnswer.isPresent() && !liveKitAnswer.get()) {
            // Webhook delivery can be delayed or lost. Remove only this stale
            // identity so the original invite can recover the same room.
            redisService.markParticipantLeft(callRoom.getId(), identity);
            return false;
        }
        return liveKitAnswer.orElse(true);
    }

    private InviteReference findOrIssueInvite(CallRoom callRoom) {
        Optional<String> existingToken = redisService.findInviteTokenByCallRoom(callRoom.getId());
        if (existingToken.isPresent()) {
            Optional<String> payload = redisService.findInvite(existingToken.get());
            if (payload.isPresent()) {
                try {
                    InvitePayload invite = deserialize(payload.get(), InvitePayload.class);
                    if (callRoom.getId().equals(invite.callRoomId())
                            && callRoom.getChild().getId().equals(invite.childId())
                            && invite.expiresAt().isAfter(now())) {
                        return new InviteReference(existingToken.get(), invite.expiresAt());
                    }
                } catch (BusinessException ignored) {
                    // Issue a fresh invite below when the reverse index is stale.
                }
            }
        }

        String token = generateToken();
        Instant expiresAt = now().plus(properties.inviteTtl());
        redisService.saveInvite(
                token,
                serialize(new InvitePayload(callRoom.getId(), callRoom.getChild().getId(), expiresAt))
        );
        redisService.saveInviteTokenForCallRoom(callRoom.getId(), token);
        return new InviteReference(token, expiresAt);
    }

    private void scheduleReconnectionTermination(CallRoom callRoom) {
        if (callRoom.getRoomStatus() == RoomStatus.WAITING
                || callRoom.getRoomStatus() == RoomStatus.ACTIVE) {
            redisService.scheduleReconnectionTermination(
                    callRoom.getId(),
                    now().plus(properties.reconnectionGraceTtl())
            );
        }
    }

    private void finishFromReconnectionGrace(CallRoom callRoom) {
        boolean analyzeAfterEnd = callRoom.getRoomStatus() == RoomStatus.ACTIVE;
        if (callRoom.getRoomStatus() == RoomStatus.WAITING
                || callRoom.getRoomStatus() == RoomStatus.ACTIVE) {
            callRoom.end(now());
            callRoomRepository.save(callRoom);
            if (analyzeAfterEnd) {
                publishCallRoomEnded(callRoom, CallRoomEndedEvent.EndSource.RECONNECTION_GRACE_EXPIRY);
            }
        }
        releaseChildLock(callRoom);
        redisService.clearParticipants(callRoom.getId());
    }

    private void publishCallRoomEnded(CallRoom callRoom, CallRoomEndedEvent.EndSource source) {
        eventPublisher.publishEvent(new CallRoomEndedEvent(
                callRoom.getId(),
                callRoom.getChild().getId(),
                source
        ));
    }

    private void publishCallRoomActivated(CallRoom callRoom, CallRoomActivatedEvent.StartSource source) {
        eventPublisher.publishEvent(new CallRoomActivatedEvent(
                callRoom.getId(),
                callRoom.getChild().getId(),
                source
        ));
    }

    private boolean isTerminal(RoomStatus status) {
        return status == RoomStatus.ENDED
                || status == RoomStatus.CANCELLED
                || status == RoomStatus.FAILED;
    }

    private boolean isRetryable(RoomStatus status) {
        return status == RoomStatus.WAITING
                || status == RoomStatus.CANCELLED
                || status == RoomStatus.FAILED;
    }

    private InvitePayload findValidInvite(String inviteToken) {
        InvitePayload invite = redisService.findInvite(inviteToken)
                .map(payload -> deserialize(payload, InvitePayload.class))
                .orElseThrow(() -> new BusinessException(ErrorCode.INVITE_EXPIRED));
        if (!invite.expiresAt().isAfter(now())) {
            redisService.deleteInvite(inviteToken);
            throw new BusinessException(ErrorCode.INVITE_EXPIRED);
        }
        return invite;
    }

    private GuestSessionPayload findValidGuestSession(String guestSessionToken) {
        if (guestSessionToken == null || guestSessionToken.isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_GUEST_SESSION);
        }

        String normalizedToken = guestSessionToken.trim();
        GuestSessionPayload guestSession = redisService.findGuestSession(normalizedToken)
                .map(this::deserializeGuestSession)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_GUEST_SESSION));
        if (guestSession.callRoomId() == null
                || guestSession.childId() == null
                || guestSession.expiresAt() == null
                || !guestSession.expiresAt().isAfter(now())) {
            redisService.deleteGuestSession(normalizedToken);
            throw new BusinessException(ErrorCode.INVALID_GUEST_SESSION);
        }
        return guestSession;
    }

    private GuestSessionPayload deserializeGuestSession(String value) {
        try {
            return objectMapper.readValue(value, GuestSessionPayload.class);
        } catch (Exception exception) {
            throw new BusinessException(ErrorCode.INVALID_GUEST_SESSION);
        }
    }

    private boolean isJoinable(RoomStatus status) {
        return status == RoomStatus.WAITING || status == RoomStatus.ACTIVE;
    }

    private boolean isDrawingUploadAllowed(RoomStatus status) {
        return status == RoomStatus.WAITING
                || status == RoomStatus.ACTIVE
                || status == RoomStatus.ENDED;
    }

    private void rejectShortCall(CallRoom callRoom, Instant referenceTime) {
        if (!CallRoomDurationPolicy.meetsMinimumDuration(callRoom, referenceTime)) {
            throw new BusinessException(ErrorCode.CALL_TOO_SHORT);
        }
    }

    private void rejectShortEndedCall(CallRoom callRoom, Instant referenceTime) {
        if (callRoom.getRoomStatus() == RoomStatus.ENDED
                && !CallRoomDurationPolicy.meetsMinimumDuration(callRoom, referenceTime)) {
            throw new BusinessException(ErrorCode.CALL_TOO_SHORT);
        }
    }

    private String issueToken(Integer callRoomId, ParticipantRole role, Integer participantId, String name) {
        String roomName = namingPolicy.liveKitRoomName(callRoomId);
        String identity = namingPolicy.participantIdentity(role, participantId, callRoomId);
        return liveKitTokenService.issueParticipantToken(
                roomName,
                identity,
                name,
                properties.liveKitTokenTtl()
        );
    }

    private CallRoomStatusResponse toStatusResponse(CallRoom callRoom) {
        Instant serverNow = now();
        return new CallRoomStatusResponse(
                callRoom.getId(),
                callRoom.getRoomStatus(),
                callRoom.getStartedAt(),
                callRoom.getEndedAt(),
                elapsedSeconds(callRoom, serverNow),
                serverNow
        );
    }

    private long elapsedSeconds(CallRoom callRoom, Instant serverNow) {
        Instant startedAt = callRoom.getStartedAt();
        if (startedAt == null) {
            return 0;
        }
        Instant effectiveEnd = callRoom.getEndedAt() == null ? serverNow : callRoom.getEndedAt();
        return Math.max(0, Duration.between(startedAt, effectiveEnd).getSeconds());
    }

    private Instant now() {
        return clock.instant();
    }

    private LocalDate diaryDate(Instant instant) {
        return instant.atZone(ZoneOffset.UTC).toLocalDate();
    }

    private String generateToken() {
        byte[] bytes = new byte[TOKEN_BYTES];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String serialize(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception exception) {
            throw new BusinessException(ErrorCode.INTERNAL_SERVER_ERROR, "Call room payload serialization failed");
        }
    }

    private <T> T deserialize(String value, Class<T> type) {
        try {
            return objectMapper.readValue(value, type);
        } catch (Exception exception) {
            throw new BusinessException(ErrorCode.INVITE_EXPIRED);
        }
    }

    private CanvasSnapshotResponse deserializeCanvasSnapshot(String value) {
        try {
            return objectMapper.readValue(value, CanvasSnapshotResponse.class);
        } catch (Exception exception) {
            throw new BusinessException(ErrorCode.INTERNAL_SERVER_ERROR, "Canvas snapshot deserialization failed");
        }
    }

    private void releaseChildLock(CallRoom callRoom) {
        redisService.releaseChildLock(callRoom.getChild().getId(), callRoom.getId());
    }

    private void releaseLockAfterFailure(Integer childId, Integer callRoomId, String creationLockValue) {
        if (callRoomId != null) {
            redisService.releaseChildLock(childId, callRoomId);
        } else {
            redisService.releaseChildLock(childId, creationLockValue);
        }
    }

    record InvitePayload(Integer callRoomId, Integer childId, Instant expiresAt) {
    }

    private record InviteReference(String token, Instant expiresAt) {
    }

    record GuestSessionPayload(Integer callRoomId, Integer childId, Instant expiresAt) {
    }

}
