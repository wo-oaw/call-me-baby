package com.callmebaby.callroom.service;

import java.time.Duration;
import java.net.URI;

import com.callmebaby.callroom.config.CallRoomProperties;
import org.springframework.stereotype.Component;

@Component
public class CallRoomRedisKeyPolicy {
    public static final String CHILD_LOCK_PREFIX = "call:lock:child:";
    public static final String INVITE_PREFIX = "call:invite:";
    public static final String INVITE_ROOM_PREFIX = "call:invite:room:";
    public static final String GUEST_SESSION_PREFIX = "call:guest-session:";
    public static final String CANVAS_PREFIX = "call:canvas:";
    public static final String SUGGESTIONS_PREFIX = "call:suggestions:";
    public static final String STT_PREFIX = "call:stt:";
    public static final String PARTICIPANTS_PREFIX = "call:participants:";
    public static final String RECONNECTION_PENDING_PREFIX = "call:reconnect:pending:";
    public static final String RECONNECTION_PENDING_INDEX = "call:reconnect:pending:index";
    public static final String DIARY_REGENERATION_SOURCE_PREFIX = "diary:regeneration:source:";
    public static final String DIARY_REGENERATION_USED_PREFIX = "diary:regeneration:used:";
    public static final String DIARY_REGENERATION_HISTORY_PREFIX = "diary:regeneration:history:";

    private final CallRoomProperties properties;

    public CallRoomRedisKeyPolicy(CallRoomProperties properties) {
        this.properties = properties;
    }

    public String childLockKey(Integer childId) {
        return CHILD_LOCK_PREFIX + requirePositive("childId", childId);
    }

    public String inviteKey(String inviteToken) {
        return INVITE_PREFIX + requireToken("inviteToken", inviteToken);
    }

    public String inviteRoomKey(Integer callRoomId) {
        return INVITE_ROOM_PREFIX + requirePositive("callRoomId", callRoomId);
    }

    public String guestSessionKey(String guestSessionToken) {
        return GUEST_SESSION_PREFIX + requireToken("guestSessionToken", guestSessionToken);
    }

    public String canvasKey(Integer callRoomId) {
        return CANVAS_PREFIX + requirePositive("callRoomId", callRoomId);
    }

    public String suggestionsKey(Integer callRoomId) {
        return SUGGESTIONS_PREFIX + requirePositive("callRoomId", callRoomId);
    }

    public String sttKey(Integer callRoomId) {
        return STT_PREFIX + requirePositive("callRoomId", callRoomId);
    }

    public String participantsKey(Integer callRoomId) {
        return PARTICIPANTS_PREFIX + requirePositive("callRoomId", callRoomId);
    }

    public String reconnectionPendingKey(Integer callRoomId) {
        return RECONNECTION_PENDING_PREFIX + requirePositive("callRoomId", callRoomId);
    }

    public String reconnectionPendingIndexKey() {
        return RECONNECTION_PENDING_INDEX;
    }

    public String diaryRegenerationSourceKey(Integer diaryId) {
        return DIARY_REGENERATION_SOURCE_PREFIX + requirePositive("diaryId", diaryId);
    }

    public String diaryRegenerationUsedKey(Integer diaryId) {
        return DIARY_REGENERATION_USED_PREFIX + requirePositive("diaryId", diaryId);
    }

    public String diaryRegenerationHistoryKey(Integer diaryId) {
        return DIARY_REGENERATION_HISTORY_PREFIX + requirePositive("diaryId", diaryId);
    }

    public Duration childLockTtl() {
        return properties.childLockTtl();
    }

    public Duration inviteTtl() {
        return properties.inviteTtl();
    }

    public Duration guestSessionTtl() {
        return properties.guestSessionTtl();
    }

    public Duration liveKitTokenTtl() {
        return properties.liveKitTokenTtl();
    }

    public Duration canvasSnapshotTtl() {
        return properties.canvasSnapshotTtl();
    }

    public Duration suggestionsTtl() {
        return properties.suggestionsTtl();
    }

    public Duration sttTtl() {
        return properties.sttTtl();
    }

    public Duration diaryRegenerationTtl() {
        return properties.diaryRegenerationTtl();
    }

    public int diaryRegenerationMaxAttempts() {
        return properties.diaryRegenerationMaxAttempts();
    }

    public int diaryRegenerationHistoryMaxEntries() {
        return diaryRegenerationMaxAttempts() + 1;
    }

    public Duration participantsTtl() {
        return properties.liveKitTokenTtl();
    }

    public Duration reconnectionGraceTtl() {
        return properties.reconnectionGraceTtl();
    }

    /**
     * Keeps the deadline key alive after the grace deadline so the scheduler can
     * observe expiry and finalize the database row instead of losing the work item.
     */
    public Duration reconnectionPendingTtl() {
        return reconnectionGraceTtl().plusHours(1);
    }

    public URI inviteUri(String inviteToken) {
        return properties.inviteUri(inviteToken);
    }

    private Integer requirePositive(String fieldName, Integer value) {
        if (value == null || value <= 0) {
            throw new IllegalArgumentException(fieldName + " must be positive");
        }
        return value;
    }

    private String requireToken(String fieldName, String token) {
        if (token == null || token.isBlank()) {
            throw new IllegalArgumentException(fieldName + " must not be blank");
        }
        return token.trim();
    }
}
