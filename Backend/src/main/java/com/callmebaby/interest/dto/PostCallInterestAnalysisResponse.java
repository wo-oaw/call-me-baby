package com.callmebaby.interest.dto;

import java.time.Instant;
import java.util.List;

import com.callmebaby.interest.entity.PostCallInterestAnalysis;
import com.callmebaby.interest.entity.PostCallInterestAnalysisCandidate;

/** 통화 후 관심사 분석 응답 */
public record PostCallInterestAnalysisResponse(
        Integer callRoomId,
        Integer childId,
        String status,
        String errorCode,
        boolean dismissed,
        boolean reviewed,
        Instant requestedAt,
        Instant startedAt,
        Instant completedAt,
        List<PostCallInterestAnalysisCandidateResponse> candidates
) {
    /** 분석 응답 변환 */
    public static PostCallInterestAnalysisResponse of(
            PostCallInterestAnalysis analysis,
            List<PostCallInterestAnalysisCandidate> candidates
    ) {
        return new PostCallInterestAnalysisResponse(
                analysis.getCallRoom().getId(),
                analysis.getCallRoom().getChild().getId(),
                analysis.getStatus().name(),
                analysis.getErrorCode(),
                analysis.isDismissed(),
                analysis.isReviewed(),
                analysis.getRequestedAt(),
                analysis.getStartedAt(),
                analysis.getCompletedAt(),
                candidates.stream().map(PostCallInterestAnalysisCandidateResponse::from).toList()
        );
    }
}
