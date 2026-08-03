package com.callmebaby.interest.dto;

import java.math.BigDecimal;

import com.callmebaby.interest.service.PostCallInterestAnalysisCandidateState;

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
            PostCallInterestAnalysisCandidateState candidate
    ) {
        return new PostCallInterestAnalysisCandidateResponse(
                candidate.interestId(),
                candidate.name(),
                candidate.category(),
                candidate.confidence(),
                candidate.decision() == null ? null : candidate.decision().name()
        );
    }
}
