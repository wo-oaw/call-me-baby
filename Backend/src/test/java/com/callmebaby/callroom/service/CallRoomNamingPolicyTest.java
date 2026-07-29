package com.callmebaby.callroom.service;

import com.callmebaby.callroom.entity.ParticipantRole;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CallRoomNamingPolicyTest {
    private final CallRoomNamingPolicy policy = new CallRoomNamingPolicy();

    @Test
    void buildsLiveKitRoomNameFromCallRoomId() {
        assertThat(policy.liveKitRoomName(15)).isEqualTo("call-room-15");
    }

    @Test
    void parsesOnlyCallMeBabyRoomNames() {
        assertThat(policy.parseCallRoomId("call-room-15")).contains(15);
        assertThat(policy.parseCallRoomId("call-room-0")).isEmpty();
        assertThat(policy.parseCallRoomId("other-room-15")).isEmpty();
        assertThat(policy.parseCallRoomId("call-room-not-a-number")).isEmpty();
    }

    @Test
    void buildsParticipantIdentitiesFromRoleAndIds() {
        assertThat(policy.parentIdentity(7, 15)).isEqualTo("parent-7-room-15");
        assertThat(policy.childIdentity(3, 15)).isEqualTo("child-3-room-15");
        assertThat(policy.participantIdentity(ParticipantRole.AI_AGENT, 1, 15))
                .isEqualTo("ai-agent-1-room-15");
    }

    @Test
    void rejectsInvalidIds() {
        assertThatThrownBy(() -> policy.liveKitRoomName(0))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("callRoomId");
    }
}
