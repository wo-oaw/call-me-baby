package com.callmebaby.callroom.entity;

import java.time.Instant;
import java.time.LocalDate;

import com.callmebaby.child.entity.Child;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.parent.entity.Parent;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CallRoomStateTransitionTest {

    @Test
    void activatesWaitingRoom() {
        CallRoom callRoom = newCallRoom();
        Instant startedAt = Instant.parse("2026-07-28T10:00:00Z");

        callRoom.activate(startedAt);

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ACTIVE);
        assertThat(callRoom.getStartedAt()).isEqualTo(startedAt);
    }

    @Test
    void recordsOnlyTheFirstChildParticipation() {
        CallRoom callRoom = newCallRoom();
        Instant firstJoinedAt = Instant.parse("2026-07-28T10:00:00Z");
        Instant secondJoinedAt = Instant.parse("2026-07-28T10:01:00Z");

        callRoom.markChildJoined(firstJoinedAt);
        callRoom.markChildJoined(secondJoinedAt);

        assertThat(callRoom.hasChildJoined()).isTrue();
        assertThat(callRoom.getChildJoinedAt()).isEqualTo(firstJoinedAt);
    }

    @Test
    void endsActiveRoom() {
        CallRoom callRoom = newCallRoom();
        Instant startedAt = Instant.parse("2026-07-28T10:00:00Z");
        Instant endedAt = Instant.parse("2026-07-28T10:30:00Z");
        callRoom.activate(startedAt);

        callRoom.end(endedAt);

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ENDED);
        assertThat(callRoom.getEndedAt()).isEqualTo(endedAt);
        assertThat(callRoom.getStartedAt()).isEqualTo(startedAt);
    }

    @Test
    void allowsEndingWaitingRoomForManualCleanup() {
        CallRoom callRoom = newCallRoom();
        Instant endedAt = Instant.parse("2026-07-28T10:30:00Z");

        callRoom.end(endedAt);

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ENDED);
        assertThat(callRoom.getEndedAt()).isEqualTo(endedAt);
    }

    @Test
    void cancelsOnlyWaitingRoom() {
        CallRoom callRoom = newCallRoom();
        Instant endedAt = Instant.parse("2026-07-28T10:30:00Z");

        callRoom.cancel(endedAt);

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.CANCELLED);
        assertThat(callRoom.getEndedAt()).isEqualTo(endedAt);
    }

    @Test
    void failsWaitingOrActiveRoom() {
        CallRoom waitingRoom = newCallRoom();
        CallRoom activeRoom = newCallRoom();
        Instant failedAt = Instant.parse("2026-07-28T10:30:00Z");
        activeRoom.activate(Instant.parse("2026-07-28T10:00:00Z"));

        waitingRoom.fail(failedAt);
        activeRoom.fail(failedAt);

        assertThat(waitingRoom.getRoomStatus()).isEqualTo(RoomStatus.FAILED);
        assertThat(activeRoom.getRoomStatus()).isEqualTo(RoomStatus.FAILED);
    }

    @Test
    void ignoresDuplicateTerminalTransition() {
        CallRoom callRoom = newCallRoom();
        Instant firstEndedAt = Instant.parse("2026-07-28T10:30:00Z");
        Instant retriedEndedAt = Instant.parse("2026-07-28T10:31:00Z");
        callRoom.end(firstEndedAt);

        callRoom.end(retriedEndedAt);

        assertThat(callRoom.getRoomStatus()).isEqualTo(RoomStatus.ENDED);
        assertThat(callRoom.getEndedAt()).isEqualTo(firstEndedAt);
    }

    @Test
    void rejectsInvalidCrossTerminalTransition() {
        CallRoom callRoom = newCallRoom();
        callRoom.cancel(Instant.parse("2026-07-28T10:30:00Z"));

        assertThatThrownBy(() -> callRoom.end(Instant.parse("2026-07-28T10:31:00Z")))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_STATUS_TRANSITION);
    }

    @Test
    void rejectsActivatingTerminalRoom() {
        CallRoom callRoom = newCallRoom();
        callRoom.end(Instant.parse("2026-07-28T10:30:00Z"));

        assertThatThrownBy(() -> callRoom.activate(Instant.parse("2026-07-28T10:31:00Z")))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_STATUS_TRANSITION);
    }

    @Test
    void rejectsMissingTransitionTimestamp() {
        CallRoom callRoom = newCallRoom();

        assertThatThrownBy(() -> callRoom.end(null))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_REQUEST);
    }

    private CallRoom newCallRoom() {
        Parent parent = Parent.create("테스트 부모");
        Child child = Child.create(
                parent,
                "테스트 아이",
                LocalDate.of(2020, 1, 1),
                null,
                null
        );
        return CallRoom.create(child);
    }
}
