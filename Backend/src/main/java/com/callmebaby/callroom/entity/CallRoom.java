package com.callmebaby.callroom.entity;

import java.time.Instant;

import com.callmebaby.child.entity.Child;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "call_rooms")
public class CallRoom {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "child_id", nullable = false)
    private Child child;

    @Enumerated(EnumType.STRING)
    @Column(name = "room_status", nullable = false, length = 10)
    private RoomStatus roomStatus = RoomStatus.WAITING;

    @Column(name = "started_at", nullable = true)
    private Instant startedAt;

    @Column(name = "ended_at", nullable = true)
    private Instant endedAt;

    @Column(name = "child_joined_at", nullable = true)
    private Instant childJoinedAt;

    private CallRoom(Child child) {
        this.child = child;
    }

    public static CallRoom create(Child child) {
        return new CallRoom(child);
    }

    public void activate(Instant startedAt) {
        requireTimestamp(startedAt);
        if (roomStatus == RoomStatus.ACTIVE) {
            return;
        }
        validateStatus(RoomStatus.WAITING);

        this.roomStatus = RoomStatus.ACTIVE;
        this.startedAt = startedAt;
    }

    public void markChildJoined(Instant joinedAt) {
        requireTimestamp(joinedAt);
        if (childJoinedAt == null) {
            childJoinedAt = joinedAt;
        }
    }

    public boolean hasChildJoined() {
        return childJoinedAt != null;
    }

    public void end(Instant endedAt) {
        requireTimestamp(endedAt);
        if (roomStatus == RoomStatus.ENDED) {
            return;
        }
        validateStatus(RoomStatus.WAITING, RoomStatus.ACTIVE);

        this.roomStatus = RoomStatus.ENDED;
        this.endedAt = endedAt;
    }

    public void cancel(Instant endedAt) {
        requireTimestamp(endedAt);
        if (roomStatus == RoomStatus.CANCELLED) {
            return;
        }
        validateStatus(RoomStatus.WAITING);

        this.roomStatus = RoomStatus.CANCELLED;
        this.endedAt = endedAt;
    }

    public void fail(Instant endedAt) {
        requireTimestamp(endedAt);
        if (roomStatus == RoomStatus.FAILED) {
            return;
        }
        validateStatus(RoomStatus.WAITING, RoomStatus.ACTIVE);

        this.roomStatus = RoomStatus.FAILED;
        this.endedAt = endedAt;
    }

    private void validateStatus(RoomStatus... allowedStatuses) {
        for (RoomStatus allowedStatus : allowedStatuses) {
            if (roomStatus == allowedStatus) {
                return;
            }
        }
        throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
    }

    private void requireTimestamp(Instant timestamp) {
        if (timestamp == null) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }
    }
}
