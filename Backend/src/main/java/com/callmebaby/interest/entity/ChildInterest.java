package com.callmebaby.interest.entity;

import java.math.BigDecimal;

import com.callmebaby.child.entity.Child;
import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.MapsId;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "child_interests")
public class ChildInterest {

    @EmbeddedId
    private ChildInterestId id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @MapsId("childId")
    @JoinColumn(name = "child_id", nullable = false)
    private Child child;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @MapsId("interestId")
    @JoinColumn(name = "interest_id", nullable = false)
    private Interest interest;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private ChildInterestSource source = ChildInterestSource.USER;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private ChildInterestStatus status = ChildInterestStatus.ACTIVE;

    @Column(name = "confidence", precision = 5, scale = 4)
    private BigDecimal confidence;

    private ChildInterest(
            Child child,
            Interest interest,
            ChildInterestSource source,
            ChildInterestStatus status,
            BigDecimal confidence
    ) {
        this.id = new ChildInterestId(child.getId(), interest.getId());
        this.child = child;
        this.interest = interest;
        this.source = source;
        this.status = status;
        this.confidence = confidence;
    }

    public static ChildInterest create(
            Child child,
            Interest interest,
            ChildInterestSource source,
            ChildInterestStatus status
    ) {
        return new ChildInterest(child, interest, source, status, null);
    }

    public static ChildInterest create(
            Child child,
            Interest interest,
            ChildInterestSource source,
            ChildInterestStatus status,
            BigDecimal confidence
    ) {
        return new ChildInterest(child, interest, source, status, confidence);
    }

    public void approve() {
        this.status = ChildInterestStatus.ACTIVE;
    }

    public void reject() {
        this.status = ChildInterestStatus.REJECTED;
    }

}
