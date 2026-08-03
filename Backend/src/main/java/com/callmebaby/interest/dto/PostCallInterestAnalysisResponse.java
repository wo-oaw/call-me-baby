package com.callmebaby.interest.dto;

import java.time.Instant;
import java.util.List;

import com.callmebaby.interest.service.PostCallInterestAnalysisState;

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
    public static PostCallInterestAnalysisResponse from(PostCallInterestAnalysisState analysis) {
        return new PostCallInterestAnalysisResponse(
                analysis.callRoomId(),
                analysis.childId(),
                analysis.status().name(),
                analysis.errorCode(),
                analysis.dismissed(),
                analysis.reviewed(),
                analysis.requestedAt(),
                analysis.startedAt(),
                analysis.completedAt(),
                analysis.candidates().stream()
                        .map(PostCallInterestAnalysisCandidateResponse::from)
                        .toList()
        );
    }
}
