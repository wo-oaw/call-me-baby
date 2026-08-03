package com.callmebaby.interest.service;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.interest.dto.PostCallInterestAnalysisResponse;
import com.callmebaby.interest.dto.PostCallInterestDecisionRequest;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.springframework.stereotype.Service;

/** 통화 후 관심사 분석 Redis 상태 관리 */
@Service
public class PostCallInterestAnalysisService {
    private final PostCallInterestAnalysisStore analysisStore;
    private final PostCallInterestCandidateWriter candidateWriter;
    private final CallRoomRepository callRoomRepository;
    private final ParentRepository parentRepository;

    /** 분석 상태 관리 구성 */
    public PostCallInterestAnalysisService(
            PostCallInterestAnalysisStore analysisStore,
            PostCallInterestCandidateWriter candidateWriter,
            CallRoomRepository callRoomRepository,
            ParentRepository parentRepository
    ) {
        this.analysisStore = analysisStore;
        this.candidateWriter = candidateWriter;
        this.callRoomRepository = callRoomRepository;
        this.parentRepository = parentRepository;
    }

    /** 분석 작업 준비 */
    public void prepare(Integer callRoomId, Integer childId) {
        analysisStore.createIfAbsent(PostCallInterestAnalysisState.pending(
                callRoomId,
                childId,
                Instant.now()
        ));
    }

    /** 분석 작업 시작 */
    public boolean start(Integer callRoomId) {
        return analysisStore.updateIf(
                callRoomId,
                state -> state.status() == PostCallInterestAnalysisStatus.PENDING,
                state -> state.start(Instant.now())
        ).isPresent();
    }

    /** 분석 작업 성공 */
    public PostCallInterestAnalysisState succeed(
            Integer callRoomId,
            List<PostCallInterestCandidateWriter.StoredCandidate> candidates
    ) {
        List<PostCallInterestAnalysisCandidateState> candidateStates = candidates.stream()
                .map(candidate -> PostCallInterestAnalysisCandidateState.pending(
                        candidate.interestId(),
                        candidate.name(),
                        candidate.category(),
                        candidate.confidence()
                ))
                .toList();
        return analysisStore.updateIf(
                callRoomId,
                state -> state.status() == PostCallInterestAnalysisStatus.RUNNING,
                state -> state.succeed(candidateStates, Instant.now())
        ).orElseThrow(() -> new BusinessException(ErrorCode.INVALID_REQUEST));
    }

    /** 분석 작업 실패 */
    public Optional<PostCallInterestAnalysisState> fail(Integer callRoomId, String errorCode) {
        return analysisStore.updateIf(
                callRoomId,
                state -> state.status() == PostCallInterestAnalysisStatus.PENDING
                        || state.status() == PostCallInterestAnalysisStatus.RUNNING,
                state -> state.fail(errorCode, Instant.now())
        );
    }

    /** 분석 상태 조회 */
    public PostCallInterestAnalysisResponse get(Integer parentId, Integer callRoomId) {
        findActiveParent(parentId);
        return PostCallInterestAnalysisResponse.from(findOwnedState(parentId, callRoomId));
    }

    /** 분석 후보 일괄 결정 */
    public PostCallInterestAnalysisResponse decide(
            Integer parentId,
            Integer callRoomId,
            PostCallInterestDecisionRequest request
    ) {
        findActiveParent(parentId);
        PostCallInterestAnalysisState state = findOwnedState(parentId, callRoomId);
        if (state.status() != PostCallInterestAnalysisStatus.SUCCEEDED
                || state.dismissed() || state.reviewed()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        Set<Integer> selectedIds = new HashSet<>(request.selectedInterestIds());
        if (selectedIds.size() != request.selectedInterestIds().size()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }
        Set<Integer> candidateIds = candidateIds(state);
        if (!candidateIds.containsAll(selectedIds)) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        PostCallInterestAnalysisState decided = analysisStore.updateIf(
                callRoomId,
                current -> current.equals(state),
                current -> current.decide(selectedIds)
        ).orElseThrow(() -> new BusinessException(ErrorCode.INVALID_REQUEST));
        try {
            candidateWriter.decide(state.childId(), candidateIds, selectedIds);
            analysisStore.delete(callRoomId);
            return PostCallInterestAnalysisResponse.from(decided);
        } catch (RuntimeException exception) {
            restoreDecisionState(callRoomId, state, decided, exception);
            throw exception;
        }
    }

    /** 분석 화면 종료 */
    public PostCallInterestAnalysisResponse dismiss(Integer parentId, Integer callRoomId) {
        findActiveParent(parentId);
        findOwnedState(parentId, callRoomId);
        PostCallInterestAnalysisState dismissed = analysisStore.updateIf(
                callRoomId,
                state -> !state.reviewed(),
                PostCallInterestAnalysisState::dismiss
        ).orElseGet(() -> analysisStore.find(callRoomId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND)));

        if (dismissed.dismissed()
                && dismissed.status() == PostCallInterestAnalysisStatus.SUCCEEDED) {
            candidateWriter.reject(dismissed.childId(), candidateIds(dismissed));
            analysisStore.delete(callRoomId);
        } else if (dismissed.dismissed()
                && dismissed.status() == PostCallInterestAnalysisStatus.FAILED) {
            analysisStore.delete(callRoomId);
        }
        return PostCallInterestAnalysisResponse.from(dismissed);
    }

    /** 분석 상태 삭제 */
    public void clear(Integer callRoomId) {
        analysisStore.delete(callRoomId);
    }

    /** 부모 소유 분석 상태 조회 */
    private PostCallInterestAnalysisState findOwnedState(Integer parentId, Integer callRoomId) {
        PostCallInterestAnalysisState state = analysisStore.find(callRoomId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        boolean owned = callRoomRepository.existsByIdAndChild_IdAndChild_Parent_Id(
                callRoomId,
                state.childId(),
                parentId
        );
        if (!owned) {
            throw new BusinessException(ErrorCode.RESOURCE_NOT_FOUND);
        }
        return state;
    }

    /** 분석 후보 ID 조회 */
    private Set<Integer> candidateIds(PostCallInterestAnalysisState state) {
        return state.candidates().stream()
                .map(PostCallInterestAnalysisCandidateState::interestId)
                .collect(java.util.stream.Collectors.toSet());
    }

    /** 후보 결정 실패 상태 복구 */
    private void restoreDecisionState(
            Integer callRoomId,
            PostCallInterestAnalysisState original,
            PostCallInterestAnalysisState decided,
            RuntimeException originalException
    ) {
        try {
            analysisStore.updateIf(
                    callRoomId,
                    state -> state.equals(decided),
                    state -> original
            );
        } catch (RuntimeException restoreException) {
            originalException.addSuppressed(restoreException);
        }
    }

    /** 활성 부모 조회 */
    private Parent findActiveParent(Integer parentId) {
        Parent parent = parentRepository.findById(parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (!parent.isAccountStatus()) {
            throw new BusinessException(ErrorCode.ACCOUNT_INACTIVE);
        }
        return parent;
    }
}
