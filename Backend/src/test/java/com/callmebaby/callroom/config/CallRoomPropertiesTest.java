package com.callmebaby.callroom.config;

import java.net.URI;
import java.time.Duration;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CallRoomPropertiesTest {

    @Test
    void exposesConfiguredExpirationValuesAsDurations() {
        CallRoomProperties properties = new CallRoomProperties(
                "http://localhost:5173/call/invites/",
                7200,
                1800,
                7200,
                3600,
                7200,
                7200,
                7200,
                600,
                3,
                45
        );

        assertThat(properties.inviteBaseUrl()).isEqualTo("http://localhost:5173/call/invites");
        assertThat(properties.childLockTtl()).isEqualTo(Duration.ofSeconds(7200));
        assertThat(properties.inviteTtl()).isEqualTo(Duration.ofSeconds(1800));
        assertThat(properties.guestSessionTtl()).isEqualTo(Duration.ofSeconds(7200));
        assertThat(properties.liveKitTokenTtl()).isEqualTo(Duration.ofSeconds(3600));
        assertThat(properties.canvasSnapshotTtl()).isEqualTo(Duration.ofSeconds(7200));
        assertThat(properties.suggestionsTtl()).isEqualTo(Duration.ofSeconds(7200));
        assertThat(properties.sttTtl()).isEqualTo(Duration.ofSeconds(7200));
        assertThat(properties.diaryRegenerationTtl()).isEqualTo(Duration.ofSeconds(600));
        assertThat(properties.diaryRegenerationMaxAttempts()).isEqualTo(3);
        assertThat(properties.reconnectionGraceTtl()).isEqualTo(Duration.ofSeconds(45));
    }

    @Test
    void buildsInviteUrlFromTheConfiguredBaseUrl() {
        CallRoomProperties properties = validProperties();

        URI inviteUri = properties.inviteUri("invite-token-123");

        assertThat(inviteUri).isEqualTo(URI.create("http://localhost:5173/call/invites/invite-token-123"));
    }

    @Test
    void rejectsBlankInviteBaseUrl() {
        assertThatThrownBy(() -> new CallRoomProperties(" ", 1, 1, 1, 1, 1, 1, 1, 300, 3, 45))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("invite base URL");
    }

    @Test
    void rejectsNonPositiveExpirationSeconds() {
        assertThatThrownBy(() -> new CallRoomProperties("http://localhost:5173/call/invites", 0, 1, 1, 1, 1, 1, 1, 300, 3, 45))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("child lock expiration");
    }

    private CallRoomProperties validProperties() {
        return new CallRoomProperties(
                "http://localhost:5173/call/invites",
                7200,
                1800,
                7200,
                3600,
                7200,
                7200,
                7200,
                600,
                3,
                45
        );
    }
}
