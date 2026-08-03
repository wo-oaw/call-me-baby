package com.callmebaby.interest.service;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.interest.dto.PostCallInterestAnalysisResponse;
import com.callmebaby.interest.dto.PostCallInterestDecisionRequest;
import com.callmebaby.interest.entity.ChildInterest;
import com.callmebaby.interest.entity.ChildInterestId;
import com.callmebaby.interest.entity.ChildInterestSource;
import com.callmebaby.interest.entity.ChildInterestStatus;
import com.callmebaby.interest.entity.PostCallInterestAnalysis;
import com.callmebaby.interest.entity.PostCallInterestAnalysisCandidate;
import com.callmebaby.interest.entity.PostCallInterestAnalysisStatus;
import com.callmebaby.interest.entity.PostCallInterestCandidateDecision;
import com.callmebaby.interest.repository.ChildInterestRepository;
import com.callmebaby.interest.repository.PostCallInterestAnalysisCandidateRepository;
import com.callmebaby.interest.repository.PostCallInterestAnalysisRepository;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 통화 후 관심사 분석 상태 관리 */
@Service
public class PostCallInterestAnalysisService {
    private final PostCallInterestAnalysisRepository analysisRepository;
    private final PostCallInterestAnalysisCandidateRepository candidateRepository;
    private final ChildInterestRepository childInterestRepository;
    private final CallRoomRepository callRoomRepository;
    private final ParentRepository parentRepository;

    /** 분석 상태 관리 구성 */
    public PostCallInterestAnalysisService(
            PostCallInterestAnalysisRepository analysisRepository,
            PostCallInterestAnalysisCandidateRepository candidateRepository,
            ChildInterestRepository childInterestRepository,
            CallRoomRepository callRoomRepository,
            ParentRepository parentRepository
    ) {
        this.analysisRepository = analysisRepository;
        this.candidateRepository = candidateRepository;
        this.childInterestRepository = childInterestRepository;
        this.callRoomRepository = callRoomRepository;
        this.parentRepository = parentRepository;
    }

    /** 분석 작업 준비 */
    @Transactional
    public void prepare(Integer callRoomId) {
        if (analysisRepository.findByCallRoom_Id(callRoomId).isPresent()) {
            return;
        }
        CallRoom callRoom = callRoomRepository.findById(callRoomId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        analysisRepository.save(PostCallInterestAnalysis.pending(callRoom, Instant.now()));
    }

    /** 분석 작업 시작 */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean start(Integer callRoomId) {
        PostCallInterestAnalysis analysis = findForUpdate(callRoomId);
        return analysis.start(Instant.now());
    }

    /** 분석 작업 실패 */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void fail(Integer callRoomId, String errorCode) {
        analysisRepository.findByCallRoomIdForUpdate(callRoomId)
                .ifPresent(analysis -> analysis.fail(errorCode, Instant.now()));
    }

    /** 분석 상태 조회 */
    @Transactional(readOnly = true)
    public PostCallInterestAnalysisResponse get(Integer parentId, Integer callRoomId) {
        findActiveParent(parentId);
        PostCallInterestAnalysis analysis = analysisRepository
                .findByCallRoom_IdAndCallRoom_Child_Parent_Id(callRoomId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        return toResponse(analysis);
    }

    /** 분석 후보 일괄 결정 */
    @Transactional
    public PostCallInterestAnalysisResponse decide(
            Integer parentId,
            Integer callRoomId,
            PostCallInterestDecisionRequest request
    ) {
        findActiveParent(parentId);
        PostCallInterestAnalysis analysis = findOwnedForUpdate(parentId, callRoomId);
        if (analysis.getStatus() != PostCallInterestAnalysisStatus.SUCCEEDED || analysis.isDismissed()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        Set<Integer> selectedIds = new HashSet<>(request.selectedInterestIds());
        if (selectedIds.size() != request.selectedInterestIds().size()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        List<PostCallInterestAnalysisCandidate> candidates = findCandidates(analysis);
        Set<Integer> candidateIds = candidates.stream()
                .map(candidate -> candidate.getInterest().getId())
                .collect(java.util.stream.Collectors.toSet());
        if (!candidateIds.containsAll(selectedIds)) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        Integer childId = analysis.getCallRoom().getChild().getId();
        for (PostCallInterestAnalysisCandidate candidate : candidates) {
            boolean approve = selectedIds.contains(candidate.getInterest().getId());
            decideCandidate(childId, candidate, approve);
        }
        analysis.review(Instant.now());
        return PostCallInterestAnalysisResponse.of(analysis, candidates);
    }

    /** 분석 화면 종료 */
    @Transactional
    public PostCallInterestAnalysisResponse dismiss(Integer parentId, Integer callRoomId) {
        findActiveParent(parentId);
        PostCallInterestAnalysis analysis = findOwnedForUpdate(parentId, callRoomId);
        if (analysis.isReviewed()) {
            return toResponse(analysis);
        }

        analysis.dismiss(Instant.now());
        List<PostCallInterestAnalysisCandidate> candidates = findCandidates(analysis);
        if (analysis.getStatus() == PostCallInterestAnalysisStatus.SUCCEEDED) {
            Integer childId = analysis.getCallRoom().getChild().getId();
            for (PostCallInterestAnalysisCandidate candidate : candidates) {
                decideCandidate(childId, candidate, false);
            }
            analysis.review(Instant.now());
        } else if (analysis.getStatus() == PostCallInterestAnalysisStatus.FAILED) {
            analysis.review(Instant.now());
        }
        return PostCallInterestAnalysisResponse.of(analysis, candidates);
    }

    /** 개별 후보 결정 */
    private void decideCandidate(
            Integer childId,
            PostCallInterestAnalysisCandidate candidate,
            boolean approve
    ) {
        PostCallInterestCandidateDecision expectedDecision = approve
                ? PostCallInterestCandidateDecision.APPROVED
                : PostCallInterestCandidateDecision.REJECTED;
        if (candidate.getDecision() != null) {
            if (candidate.getDecision() != expectedDecision) {
                throw new BusinessException(ErrorCode.INVALID_REQUEST);
            }
            return;
        }

        Integer interestId = candidate.getInterest().getId();
        ChildInterest childInterest = childInterestRepository
                .findById(new ChildInterestId(childId, interestId))
                .filter(item -> item.getSource() == ChildInterestSource.AI)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        ChildInterestStatus expectedStatus = approve
                ? ChildInterestStatus.ACTIVE
                : ChildInterestStatus.REJECTED;
        if (childInterest.getStatus() == ChildInterestStatus.PENDING) {
            if (approve) {
                childInterest.approve();
                candidate.approve();
            } else {
                childInterest.reject();
                candidate.reject();
            }
            return;
        }
        if (childInterest.getStatus() != expectedStatus) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }
        if (approve) {
            candidate.approve();
        } else {
            candidate.reject();
        }
    }

    /** 분석 응답 생성 */
    private PostCallInterestAnalysisResponse toResponse(PostCallInterestAnalysis analysis) {
        return PostCallInterestAnalysisResponse.of(analysis, findCandidates(analysis));
    }

    /** 분석 후보 조회 */
    private List<PostCallInterestAnalysisCandidate> findCandidates(PostCallInterestAnalysis analysis) {
        return candidateRepository.findAllByAnalysis_IdOrderByInterest_IdAsc(analysis.getId());
    }

    /** 분석 작업 잠금 조회 */
    private PostCallInterestAnalysis findForUpdate(Integer callRoomId) {
        return analysisRepository.findByCallRoomIdForUpdate(callRoomId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    /** 부모 소유 분석 잠금 조회 */
    private PostCallInterestAnalysis findOwnedForUpdate(Integer parentId, Integer callRoomId) {
        return analysisRepository.findOwnedByCallRoomIdForUpdate(callRoomId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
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
