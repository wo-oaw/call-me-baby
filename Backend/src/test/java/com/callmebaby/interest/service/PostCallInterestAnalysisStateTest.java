package com.callmebaby.interest.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** Redis 관심사 분석 상태 테스트 */
class PostCallInterestAnalysisStateTest {

    /** 분석 상태 전환 확인 */
    @Test
    void transitionsFromPendingToSucceeded() {
        Instant requestedAt = Instant.parse("2026-08-03T00:00:00Z");
        Instant startedAt = requestedAt.plusSeconds(1);
        Instant completedAt = requestedAt.plusSeconds(2);

        PostCallInterestAnalysisState state = PostCallInterestAnalysisState
                .pending(15, 7, requestedAt)
                .start(startedAt)
                .succeed(List.of(candidate()), completedAt);

        assertThat(state.status()).isEqualTo(PostCallInterestAnalysisStatus.SUCCEEDED);
        assertThat(state.startedAt()).isEqualTo(startedAt);
        assertThat(state.completedAt()).isEqualTo(completedAt);
        assertThat(state.candidates()).singleElement()
                .extracting(PostCallInterestAnalysisCandidateState::decision)
                .isNull();
    }

    /** 실행 중 화면 종료 경합 처리 확인 */
    @Test
    void rejectsCandidatesCompletedAfterDismissal() {
        Instant requestedAt = Instant.parse("2026-08-03T00:00:00Z");

        PostCallInterestAnalysisState state = PostCallInterestAnalysisState
                .pending(15, 7, requestedAt)
                .start(requestedAt.plusSeconds(1))
                .dismiss()
                .succeed(List.of(candidate()), requestedAt.plusSeconds(2));

        assertThat(state.dismissed()).isTrue();
        assertThat(state.reviewed()).isTrue();
        assertThat(state.candidates()).singleElement()
                .extracting(PostCallInterestAnalysisCandidateState::decision)
                .isEqualTo(PostCallInterestCandidateDecision.REJECTED);
    }

    /** 부모 선택 상태 반영 확인 */
    @Test
    void decidesSelectedCandidates() {
        Instant requestedAt = Instant.parse("2026-08-03T00:00:00Z");
        PostCallInterestAnalysisCandidateState second =
                PostCallInterestAnalysisCandidateState.pending(
                        12,
                        "우주",
                        "과학",
                        new BigDecimal("0.8")
                );
        PostCallInterestAnalysisState state = PostCallInterestAnalysisState
                .pending(15, 7, requestedAt)
                .start(requestedAt.plusSeconds(1))
                .succeed(List.of(candidate(), second), requestedAt.plusSeconds(2))
                .decide(Set.of(11));

        assertThat(state.reviewed()).isTrue();
        assertThat(state.candidates())
                .extracting(PostCallInterestAnalysisCandidateState::decision)
                .containsExactly(
                        PostCallInterestCandidateDecision.APPROVED,
                        PostCallInterestCandidateDecision.REJECTED
                );
    }

    /** 관심사 후보 생성 */
    private PostCallInterestAnalysisCandidateState candidate() {
        return PostCallInterestAnalysisCandidateState.pending(
                11,
                "공룡",
                "과학",
                new BigDecimal("0.9")
        );
    }
}
