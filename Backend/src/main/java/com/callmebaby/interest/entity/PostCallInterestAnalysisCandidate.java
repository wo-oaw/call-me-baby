package com.callmebaby.interest.entity;

import java.math.BigDecimal;

import com.callmebaby.interest.entity.Interest;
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
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 통화별 관심사 분석 후보 */
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(
        name = "post_call_interest_analysis_candidates",
        uniqueConstraints = @UniqueConstraint(
                name = "UK_interest_analysis_candidates_analysis_interest",
                columnNames = {"analysis_id", "interest_id"}
        )
)
public class PostCallInterestAnalysisCandidate {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "analysis_id", nullable = false)
    private PostCallInterestAnalysis analysis;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "interest_id", nullable = false)
    private Interest interest;

    @Column(precision = 5, scale = 4)
    private BigDecimal confidence;

    @Enumerated(EnumType.STRING)
    @Column(length = 10)
    private PostCallInterestCandidateDecision decision;

    /** 분석 후보 초기화 */
    private PostCallInterestAnalysisCandidate(
            PostCallInterestAnalysis analysis,
            Interest interest,
            BigDecimal confidence,
            PostCallInterestCandidateDecision decision
    ) {
        this.analysis = analysis;
        this.interest = interest;
        this.confidence = confidence;
        this.decision = decision;
    }

    /** 분석 후보 생성 */
    public static PostCallInterestAnalysisCandidate create(
            PostCallInterestAnalysis analysis,
            Interest interest,
            BigDecimal confidence,
            boolean rejected
    ) {
        return new PostCallInterestAnalysisCandidate(
                analysis,
                interest,
                confidence,
                rejected ? PostCallInterestCandidateDecision.REJECTED : null
        );
    }

    /** 후보 승인 */
    public void approve() {
        this.decision = PostCallInterestCandidateDecision.APPROVED;
    }

    /** 후보 거절 */
    public void reject() {
        this.decision = PostCallInterestCandidateDecision.REJECTED;
    }
}
