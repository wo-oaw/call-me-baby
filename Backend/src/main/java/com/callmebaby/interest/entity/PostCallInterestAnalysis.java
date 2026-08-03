package com.callmebaby.interest.entity;

import java.time.Instant;

import com.callmebaby.callroom.entity.CallRoom;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 통화 후 관심사 분석 작업 */
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "post_call_interest_analyses")
public class PostCallInterestAnalysis {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "call_room_id", nullable = false, unique = true)
    private CallRoom callRoom;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private PostCallInterestAnalysisStatus status;

    @Column(name = "error_code", length = 50)
    private String errorCode;

    @Column(name = "requested_at", nullable = false)
    private Instant requestedAt;

    @Column(name = "started_at")
    private Instant startedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "dismissed_at")
    private Instant dismissedAt;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    /** 분석 작업 초기화 */
    private PostCallInterestAnalysis(CallRoom callRoom, Instant requestedAt) {
        this.callRoom = callRoom;
        this.status = PostCallInterestAnalysisStatus.PENDING;
        this.requestedAt = requestedAt;
    }

    /** 대기 작업 생성 */
    public static PostCallInterestAnalysis pending(CallRoom callRoom, Instant requestedAt) {
        return new PostCallInterestAnalysis(callRoom, requestedAt);
    }

    /** 분석 시작 */
    public boolean start(Instant startedAt) {
        if (status != PostCallInterestAnalysisStatus.PENDING) {
            return false;
        }
        this.status = PostCallInterestAnalysisStatus.RUNNING;
        this.startedAt = startedAt;
        return true;
    }

    /** 분석 성공 */
    public void succeed(Instant completedAt) {
        this.status = PostCallInterestAnalysisStatus.SUCCEEDED;
        this.completedAt = completedAt;
        this.errorCode = null;
    }

    /** 분석 실패 */
    public void fail(String errorCode, Instant completedAt) {
        if (status == PostCallInterestAnalysisStatus.SUCCEEDED) {
            return;
        }
        this.status = PostCallInterestAnalysisStatus.FAILED;
        this.errorCode = errorCode;
        this.completedAt = completedAt;
    }

    /** 화면 종료 표시 */
    public void dismiss(Instant dismissedAt) {
        if (this.dismissedAt == null) {
            this.dismissedAt = dismissedAt;
        }
    }

    /** 후보 검토 완료 */
    public void review(Instant reviewedAt) {
        if (this.reviewedAt == null) {
            this.reviewedAt = reviewedAt;
        }
    }

    /** 화면 종료 여부 확인 */
    public boolean isDismissed() {
        return dismissedAt != null;
    }

    /** 후보 검토 여부 확인 */
    public boolean isReviewed() {
        return reviewedAt != null;
    }
}
