package com.callmebaby.callroom.config;

import java.time.Duration;
import java.net.URI;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.call-room")
public record CallRoomProperties(
        String inviteBaseUrl,
        long childLockExpirationSeconds,
        long inviteExpirationSeconds,
        long guestSessionExpirationSeconds,
        long liveKitTokenExpirationSeconds,
        long canvasSnapshotExpirationSeconds,
        long suggestionsExpirationSeconds,
        long sttExpirationSeconds,
        long diaryRegenerationExpirationSeconds,
        int diaryRegenerationMaxAttempts,
        long reconnectionGraceExpirationSeconds
) {
    public CallRoomProperties {
        inviteBaseUrl = normalizeInviteBaseUrl(inviteBaseUrl);
        validatePositive("child lock expiration", childLockExpirationSeconds);
        validatePositive("invite expiration", inviteExpirationSeconds);
        validatePositive("guest session expiration", guestSessionExpirationSeconds);
        validatePositive("LiveKit token expiration", liveKitTokenExpirationSeconds);
        validatePositive("canvas snapshot expiration", canvasSnapshotExpirationSeconds);
        validatePositive("suggestions expiration", suggestionsExpirationSeconds);
        validatePositive("STT expiration", sttExpirationSeconds);
        validatePositive("diary regeneration expiration", diaryRegenerationExpirationSeconds);
        validatePositive("diary regeneration max attempts", diaryRegenerationMaxAttempts);
        validatePositive("reconnection grace expiration", reconnectionGraceExpirationSeconds);
    }

    public Duration childLockTtl() {
        return Duration.ofSeconds(childLockExpirationSeconds);
    }

    public Duration inviteTtl() {
        return Duration.ofSeconds(inviteExpirationSeconds);
    }

    public Duration guestSessionTtl() {
        return Duration.ofSeconds(guestSessionExpirationSeconds);
    }

    public Duration liveKitTokenTtl() {
        return Duration.ofSeconds(liveKitTokenExpirationSeconds);
    }

    public Duration canvasSnapshotTtl() {
        return Duration.ofSeconds(canvasSnapshotExpirationSeconds);
    }

    public Duration suggestionsTtl() {
        return Duration.ofSeconds(suggestionsExpirationSeconds);
    }

    public Duration sttTtl() {
        return Duration.ofSeconds(sttExpirationSeconds);
    }

    public Duration diaryRegenerationTtl() {
        return Duration.ofSeconds(diaryRegenerationExpirationSeconds);
    }

    public int diaryRegenerationMaxAttempts() {
        return diaryRegenerationMaxAttempts;
    }

    public Duration reconnectionGraceTtl() {
        return Duration.ofSeconds(reconnectionGraceExpirationSeconds);
    }

    public URI inviteUri(String inviteToken) {
        if (inviteToken == null || inviteToken.isBlank()) {
            throw new IllegalArgumentException("invite token must not be blank");
        }
        return URI.create(inviteBaseUrl + "/" + inviteToken.trim());
    }

    private static String normalizeInviteBaseUrl(String inviteBaseUrl) {
        if (inviteBaseUrl == null || inviteBaseUrl.isBlank()) {
            throw new IllegalArgumentException("Call room invite base URL must not be blank");
        }

        String normalized = inviteBaseUrl.trim();
        while (normalized.endsWith("/")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        return normalized;
    }

    private static void validatePositive(String name, long value) {
        if (value <= 0) {
            throw new IllegalArgumentException("Call room " + name + " must be positive");
        }
    }
}
