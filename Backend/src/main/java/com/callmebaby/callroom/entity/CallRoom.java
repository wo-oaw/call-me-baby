package com.callmebaby.callroom.entity;

import java.time.Instant;

import com.callmebaby.child.entity.Child;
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

    private CallRoom(Child child) {
        this.child = child;
    }

    public static CallRoom create(Child child) {
        return new CallRoom(child);
    }

    public void activate(Instant startedAt) {
        this.roomStatus = RoomStatus.ACTIVE;
        this.startedAt = startedAt;
    }

    public void end(Instant endedAt) {
        this.roomStatus = RoomStatus.ENDED;
        this.endedAt = endedAt;
    }

    public void cancel(Instant endedAt) {
        this.roomStatus = RoomStatus.CANCELLED;
        this.endedAt = endedAt;
    }

    public void fail(Instant endedAt) {
        this.roomStatus = RoomStatus.FAILED;
        this.endedAt = endedAt;
    }

}
