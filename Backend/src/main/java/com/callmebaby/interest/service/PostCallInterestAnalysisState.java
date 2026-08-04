package com.callmebaby.interest.service;

import java.time.Instant;
import java.util.List;
import java.util.Set;

/** Redis 통화 후 관심사 분석 상태 */
public record PostCallInterestAnalysisState(
        Integer callRoomId,
        Integer childId,
        PostCallInterestAnalysisStatus status,
        String errorCode,
        boolean dismissed,
        boolean reviewed,
        Instant requestedAt,
        Instant startedAt,
        Instant completedAt,
        List<PostCallInterestAnalysisCandidateState> candidates
) {
    /** 대기 상태 생성 */
    public static PostCallInterestAnalysisState pending(
            Integer callRoomId,
            Integer childId,
            Instant requestedAt
    ) {
        return new PostCallInterestAnalysisState(
                callRoomId,
                childId,
                PostCallInterestAnalysisStatus.PENDING,
                null,
                false,
                false,
                requestedAt,
                null,
                null,
                List.of()
        );
    }

    /** 실행 상태 전환 */
    public PostCallInterestAnalysisState start(Instant startedAt) {
        return copy(
                PostCallInterestAnalysisStatus.RUNNING,
                null,
                dismissed,
                reviewed,
                this.startedAt == null ? startedAt : this.startedAt,
                null,
                candidates
        );
    }

    /** 성공 상태 전환 */
    public PostCallInterestAnalysisState succeed(
            List<PostCallInterestAnalysisCandidateState> candidates,
            Instant completedAt
    ) {
        List<PostCallInterestAnalysisCandidateState> decidedCandidates = dismissed
                ? candidates.stream().map(candidate -> candidate.decide(false)).toList()
                : List.copyOf(candidates);
        return copy(
                PostCallInterestAnalysisStatus.SUCCEEDED,
                null,
                dismissed,
                dismissed,
                startedAt,
                completedAt,
                decidedCandidates
        );
    }

    /** 실패 상태 전환 */
    public PostCallInterestAnalysisState fail(String errorCode, Instant completedAt) {
        return copy(
                PostCallInterestAnalysisStatus.FAILED,
                errorCode,
                dismissed,
                dismissed,
                startedAt,
                completedAt,
                List.of()
        );
    }

    /** 화면 종료 상태 전환 */
    public PostCallInterestAnalysisState dismiss() {
        boolean terminal = status == PostCallInterestAnalysisStatus.SUCCEEDED
                || status == PostCallInterestAnalysisStatus.FAILED;
        List<PostCallInterestAnalysisCandidateState> rejectedCandidates = candidates.stream()
                .map(candidate -> candidate.decide(false))
                .toList();
        return copy(
                status,
                errorCode,
                true,
                terminal,
                startedAt,
                completedAt,
                rejectedCandidates
        );
    }

    /** 후보 결정 상태 전환 */
    public PostCallInterestAnalysisState decide(Set<Integer> selectedInterestIds) {
        List<PostCallInterestAnalysisCandidateState> decidedCandidates = candidates.stream()
                .map(candidate -> candidate.decide(selectedInterestIds.contains(candidate.interestId())))
                .toList();
        return copy(
                status,
                errorCode,
                dismissed,
                true,
                startedAt,
                completedAt,
                decidedCandidates
        );
    }

    /** 상태 복사 */
    private PostCallInterestAnalysisState copy(
            PostCallInterestAnalysisStatus status,
            String errorCode,
            boolean dismissed,
            boolean reviewed,
            Instant startedAt,
            Instant completedAt,
            List<PostCallInterestAnalysisCandidateState> candidates
    ) {
        return new PostCallInterestAnalysisState(
                callRoomId,
                childId,
                status,
                errorCode,
                dismissed,
                reviewed,
                requestedAt,
                startedAt,
                completedAt,
                List.copyOf(candidates)
        );
    }
}
