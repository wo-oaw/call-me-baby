package com.callmebaby.interest.service;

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

/** AI 후보를 기존 관심사 마스터와 연결해 부모 확인 대기로 저장 */
@Service
public class PostCallInterestCandidateWriter {
    private final ChildRepository childRepository;
    private final InterestRepository interestRepository;
    private final ChildInterestRepository childInterestRepository;

    public PostCallInterestCandidateWriter(
            ChildRepository childRepository,
            InterestRepository interestRepository,
            ChildInterestRepository childInterestRepository
    ) {
        this.childRepository = childRepository;
        this.interestRepository = interestRepository;
        this.childInterestRepository = childInterestRepository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public StoreResult store(Integer childId, List<PostCallInterestCandidate> candidates) {
        if (candidates.isEmpty()) {
            return new StoreResult(0, 0, 0);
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
        }

        if (!additions.isEmpty()) {
            childInterestRepository.saveAll(additions);
        }
        return new StoreResult(additions.size(), existingCount, missingCatalogCount);
    }

    public record StoreResult(int storedCount, int existingCount, int missingCatalogCount) {
    }
}
