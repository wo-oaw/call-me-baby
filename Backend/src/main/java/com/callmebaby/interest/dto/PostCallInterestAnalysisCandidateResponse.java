package com.callmebaby.interest.dto;

import java.math.BigDecimal;

import com.callmebaby.interest.entity.PostCallInterestAnalysisCandidate;

/** 통화 후 관심사 분석 후보 응답 */
public record PostCallInterestAnalysisCandidateResponse(
        Integer interestId,
        String name,
        String category,
        BigDecimal confidence,
        String decision
) {
    /** 후보 응답 변환 */
    public static PostCallInterestAnalysisCandidateResponse from(
            PostCallInterestAnalysisCandidate candidate
    ) {
        return new PostCallInterestAnalysisCandidateResponse(
                candidate.getInterest().getId(),
                candidate.getInterest().getName(),
                candidate.getInterest().getCategory(),
                candidate.getConfidence(),
                candidate.getDecision() == null ? null : candidate.getDecision().name()
        );
    }
}
