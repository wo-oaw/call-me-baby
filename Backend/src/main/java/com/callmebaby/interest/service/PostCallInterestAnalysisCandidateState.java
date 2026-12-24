package com.callmebaby.interest.service;

import java.math.BigDecimal;

/** Redis 관심사 분석 후보 상태 */
public record PostCallInterestAnalysisCandidateState(
        Integer interestId,
        String name,
        String category,
        BigDecimal confidence,
        PostCallInterestCandidateDecision decision
) {
    /** 미결정 후보 생성 */
    public static PostCallInterestAnalysisCandidateState pending(
            Integer interestId,
            String name,
            String category,
            BigDecimal confidence
    ) {
        return new PostCallInterestAnalysisCandidateState(
                interestId,
                name,
                category,
                confidence,
                null
        );
    }

    /** 후보 결정 반영 */
    public PostCallInterestAnalysisCandidateState decide(boolean approved) {
        return new PostCallInterestAnalysisCandidateState(
                interestId,
                name,
                category,
                confidence,
                approved
                        ? PostCallInterestCandidateDecision.APPROVED
                        : PostCallInterestCandidateDecision.REJECTED
        );
    }
}
