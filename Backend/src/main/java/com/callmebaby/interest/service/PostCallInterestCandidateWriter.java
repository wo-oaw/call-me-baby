package com.callmebaby.interest.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.conversation.AiTopicClient.PostCallInterestCandidate;
import com.callmebaby.interest.entity.ChildInterest;
import com.callmebaby.interest.entity.ChildInterestSource;
import com.callmebaby.interest.entity.ChildInterestStatus;
import com.callmebaby.interest.entity.Interest;
import com.callmebaby.interest.repository.ChildInterestRepository;
import com.callmebaby.interest.repository.InterestRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** AI 관심사 후보 DB 저장과 부모 결정 처리 */
@Service
public class PostCallInterestCandidateWriter {
    private final ChildRepository childRepository;
    private final InterestRepository interestRepository;
    private final ChildInterestRepository childInterestRepository;

    /** 관심사 후보 저장 구성 */
    public PostCallInterestCandidateWriter(
            ChildRepository childRepository,
            InterestRepository interestRepository,
            ChildInterestRepository childInterestRepository
    ) {
        this.childRepository = childRepository;
        this.interestRepository = interestRepository;
        this.childInterestRepository = childInterestRepository;
    }

    /** AI 후보 부모 확인 대기 저장 */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public StoreResult store(Integer childId, List<PostCallInterestCandidate> candidates) {
        if (candidates.isEmpty()) {
            return new StoreResult(0, 0, 0, List.of());
        }

        Child child = childRepository.findById(childId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        Set<String> candidateNames = candidates.stream()
                .map(PostCallInterestCandidate::catalogInterestName)
                .collect(Collectors.toSet());
        Map<String, Interest> interestsByName = new HashMap<>();
        interestRepository.findAllByNameInAndActiveTrue(candidateNames)
                .forEach(interest -> interestsByName.put(interest.getName(), interest));

        Set<Integer> existingInterestIds = new HashSet<>();
        childInterestRepository.findAllByChild_IdOrderByInterest_IdAsc(childId)
                .forEach(item -> existingInterestIds.add(item.getInterest().getId()));

        int existingCount = 0;
        int missingCatalogCount = 0;
        List<ChildInterest> additions = new ArrayList<>();
        List<StoredCandidate> storedCandidates = new ArrayList<>();
        for (PostCallInterestCandidate candidate : candidates) {
            Interest interest = interestsByName.get(candidate.catalogInterestName());
            if (interest == null) {
                missingCatalogCount++;
                continue;
            }
            if (!existingInterestIds.add(interest.getId())) {
                existingCount++;
                continue;
            }
            additions.add(ChildInterest.create(
                    child,
                    interest,
                    ChildInterestSource.AI,
                    ChildInterestStatus.PENDING,
                    candidate.score()
            ));
            storedCandidates.add(new StoredCandidate(
                    interest.getId(),
                    interest.getName(),
                    interest.getCategory(),
                    candidate.score()
            ));
        }

        if (!additions.isEmpty()) {
            childInterestRepository.saveAll(additions);
        }
        return new StoreResult(
                additions.size(),
                existingCount,
                missingCatalogCount,
                List.copyOf(storedCandidates)
        );
    }

    /** 관심사 후보 승인과 거절 */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void decide(
            Integer childId,
            Set<Integer> candidateIds,
            Set<Integer> selectedIds
    ) {
        applyDecisions(childId, candidateIds, selectedIds);
    }

    /** 관심사 후보 전체 거절 */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void reject(Integer childId, Set<Integer> candidateIds) {
        applyDecisions(childId, candidateIds, Set.of());
    }

    /** 관심사 후보 상태 변경 */
    private void applyDecisions(
            Integer childId,
            Set<Integer> candidateIds,
            Set<Integer> selectedIds
    ) {
        if (candidateIds.isEmpty()) {
            return;
        }
        if (!candidateIds.containsAll(selectedIds)) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        Map<Integer, ChildInterest> candidatesById = childInterestRepository
                .findAllByChild_IdOrderByInterest_IdAsc(childId)
                .stream()
                .filter(item -> candidateIds.contains(item.getInterest().getId()))
                .filter(item -> item.getSource() == ChildInterestSource.AI)
                .collect(Collectors.toMap(item -> item.getInterest().getId(), item -> item));
        if (candidatesById.size() != candidateIds.size()) {
            throw new BusinessException(ErrorCode.RESOURCE_NOT_FOUND);
        }

        for (Integer candidateId : candidateIds) {
            ChildInterest candidate = candidatesById.get(candidateId);
            boolean approve = selectedIds.contains(candidateId);
            ChildInterestStatus expectedStatus = approve
                    ? ChildInterestStatus.ACTIVE
                    : ChildInterestStatus.REJECTED;
            if (candidate.getStatus() == ChildInterestStatus.PENDING) {
                if (approve) {
                    candidate.approve();
                } else {
                    candidate.reject();
                }
            } else if (candidate.getStatus() != expectedStatus) {
                throw new BusinessException(ErrorCode.INVALID_REQUEST);
            }
        }
    }

    /** 저장된 관심사 후보 */
    public record StoredCandidate(
            Integer interestId,
            String name,
            String category,
            BigDecimal confidence
    ) {
    }

    /** 관심사 후보 저장 결과 */
    public record StoreResult(
            int storedCount,
            int existingCount,
            int missingCatalogCount,
            List<StoredCandidate> storedCandidates
    ) {
    }
}
