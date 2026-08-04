package com.callmebaby.interest.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.interest.dto.PostCallInterestDecisionRequest;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Redis 관심사 분석 서비스 테스트 */
class PostCallInterestAnalysisServiceTest {
    private PostCallInterestAnalysisStore analysisStore;
    private PostCallInterestCandidateWriter candidateWriter;
    private CallRoomRepository callRoomRepository;
    private ParentRepository parentRepository;
    private PostCallInterestAnalysisService service;

    /** 테스트 대상 준비 */
    @BeforeEach
    void setUp() {
        analysisStore = mock(PostCallInterestAnalysisStore.class);
        candidateWriter = mock(PostCallInterestCandidateWriter.class);
        callRoomRepository = mock(CallRoomRepository.class);
        parentRepository = mock(ParentRepository.class);
        service = new PostCallInterestAnalysisService(
                analysisStore,
                candidateWriter,
                callRoomRepository,
                parentRepository
        );
        when(parentRepository.findById(1)).thenReturn(Optional.of(Parent.create("부모")));
        when(callRoomRepository.existsByIdAndChild_IdAndChild_Parent_Id(15, 7, 1))
                .thenReturn(true);
    }

    /** 부모 선택 후 임시 상태 삭제 확인 */
    @Test
    void decidesCandidatesAndDeletesTemporaryState() {
        PostCallInterestAnalysisState succeeded = succeededState();
        PostCallInterestAnalysisState decided = succeeded.decide(Set.of(11));
        when(analysisStore.find(15)).thenReturn(Optional.of(succeeded));
        when(analysisStore.updateIf(any(), any(), any())).thenReturn(Optional.of(decided));

        var response = service.decide(
                1,
                15,
                new PostCallInterestDecisionRequest(List.of(11))
        );

        verify(candidateWriter).decide(7, Set.of(11, 12), Set.of(11));
        verify(analysisStore).delete(15);
        assertThat(response.reviewed()).isTrue();
        assertThat(response.candidates())
                .extracting(candidate -> candidate.decision())
                .containsExactly("APPROVED", "REJECTED");
    }

    /** 실행 중 화면 종료 상태 유지 확인 */
    @Test
    void keepsDismissedMarkerUntilRunningAnalysisCompletes() {
        Instant requestedAt = Instant.parse("2026-08-03T00:00:00Z");
        PostCallInterestAnalysisState running = PostCallInterestAnalysisState
                .pending(15, 7, requestedAt)
                .start(requestedAt.plusSeconds(1));
        PostCallInterestAnalysisState dismissed = running.dismiss();
        when(analysisStore.find(15)).thenReturn(Optional.of(running));
        when(analysisStore.updateIf(any(), any(), any())).thenReturn(Optional.of(dismissed));

        var response = service.dismiss(1, 15);

        assertThat(response.dismissed()).isTrue();
        assertThat(response.reviewed()).isFalse();
        verify(candidateWriter, never()).reject(any(), any());
        verify(analysisStore, never()).delete(15);
    }

    /** 완료 후 화면 종료 후보 정리 확인 */
    @Test
    void rejectsCandidatesAndDeletesSucceededStateOnDismissal() {
        PostCallInterestAnalysisState succeeded = succeededState();
        PostCallInterestAnalysisState dismissed = succeeded.dismiss();
        when(analysisStore.find(15)).thenReturn(Optional.of(succeeded));
        when(analysisStore.updateIf(any(), any(), any())).thenReturn(Optional.of(dismissed));

        var response = service.dismiss(1, 15);

        verify(candidateWriter).reject(7, Set.of(11, 12));
        verify(analysisStore).delete(15);
        assertThat(response.reviewed()).isTrue();
    }

    /** 후보 결정과 화면 종료 경합 차단 확인 */
    @Test
    void doesNotRejectCandidatesAlreadyClaimedByDecision() {
        PostCallInterestAnalysisState succeeded = succeededState();
        PostCallInterestAnalysisState decided = succeeded.decide(Set.of(11));
        when(analysisStore.find(15))
                .thenReturn(Optional.of(succeeded))
                .thenReturn(Optional.of(decided));
        when(analysisStore.updateIf(any(), any(), any())).thenReturn(Optional.empty());

        var response = service.dismiss(1, 15);

        verify(candidateWriter, never()).reject(any(), any());
        verify(analysisStore, never()).delete(15);
        assertThat(response.reviewed()).isTrue();
        assertThat(response.dismissed()).isFalse();
    }

    /** 성공 분석 상태 생성 */
    private PostCallInterestAnalysisState succeededState() {
        Instant requestedAt = Instant.parse("2026-08-03T00:00:00Z");
        return PostCallInterestAnalysisState
                .pending(15, 7, requestedAt)
                .start(requestedAt.plusSeconds(1))
                .succeed(
                        List.of(candidate(11, "공룡"), candidate(12, "우주")),
                        requestedAt.plusSeconds(2)
                );
    }

    /** 관심사 후보 생성 */
    private PostCallInterestAnalysisCandidateState candidate(Integer interestId, String name) {
        return PostCallInterestAnalysisCandidateState.pending(
                interestId,
                name,
                "과학",
                new BigDecimal("0.9")
        );
    }
}
