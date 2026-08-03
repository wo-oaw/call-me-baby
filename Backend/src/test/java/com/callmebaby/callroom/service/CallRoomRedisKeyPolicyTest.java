package com.callmebaby.callroom.service;

import java.net.URI;
import java.time.Duration;

import com.callmebaby.callroom.config.CallRoomProperties;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CallRoomRedisKeyPolicyTest {
    private final CallRoomRedisKeyPolicy policy = new CallRoomRedisKeyPolicy(new CallRoomProperties(
            "http://localhost:5173/call/invites",
            7200,
            1800,
            7200,
            3600,
            7200,
            7200,
            7200,
            300,
            3
    ));

    @Test
    void buildsRedisKeysWithFixedPrefixes() {
        assertThat(policy.childLockKey(3)).isEqualTo("call:lock:child:3");
        assertThat(policy.inviteKey("invite-token")).isEqualTo("call:invite:invite-token");
        assertThat(policy.guestSessionKey("guest-token")).isEqualTo("call:guest-session:guest-token");
        assertThat(policy.canvasKey(15)).isEqualTo("call:canvas:15");
        assertThat(policy.suggestionsKey(15)).isEqualTo("call:suggestions:15");
        assertThat(policy.sttKey(15)).isEqualTo("call:stt:15");
        assertThat(policy.participantsKey(15)).isEqualTo("call:participants:15");
        assertThat(policy.diaryRegenerationSourceKey(25)).isEqualTo("diary:regeneration:source:25");
        assertThat(policy.diaryRegenerationUsedKey(25)).isEqualTo("diary:regeneration:used:25");
        assertThat(policy.conversationSignalStreamKey()).isEqualTo("conversation:signals");
        assertThat(policy.conversationSignalDeadStreamKey()).isEqualTo("conversation:signals:dead");
    }

    @Test
    void exposesRedisTtlsFromProperties() {
        assertThat(policy.childLockTtl()).isEqualTo(Duration.ofSeconds(7200));
        assertThat(policy.inviteTtl()).isEqualTo(Duration.ofSeconds(1800));
        assertThat(policy.guestSessionTtl()).isEqualTo(Duration.ofSeconds(7200));
        assertThat(policy.canvasSnapshotTtl()).isEqualTo(Duration.ofSeconds(7200));
        assertThat(policy.suggestionsTtl()).isEqualTo(Duration.ofSeconds(7200));
        assertThat(policy.sttTtl()).isEqualTo(Duration.ofSeconds(7200));
        assertThat(policy.diaryRegenerationTtl()).isEqualTo(Duration.ofSeconds(300));
        assertThat(policy.diaryRegenerationMaxAttempts()).isEqualTo(3);
    }

    @Test
    void exposesLiveKitTokenTtlAndInviteUrlForCallRoomResponses() {
        assertThat(policy.liveKitTokenTtl()).isEqualTo(Duration.ofSeconds(3600));
        assertThat(policy.inviteUri("invite-token"))
                .isEqualTo(URI.create("http://localhost:5173/call/invites/invite-token"));
    }

    @Test
    void rejectsInvalidKeyArguments() {
        assertThatThrownBy(() -> policy.childLockKey(null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("childId");
        assertThatThrownBy(() -> policy.inviteKey(" "))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("inviteToken");
    }
}
