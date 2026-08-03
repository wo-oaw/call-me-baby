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
import com.callmebaby.interest.entity.PostCallInterestAnalysis;
import com.callmebaby.interest.entity.PostCallInterestAnalysisCandidate;
import com.callmebaby.interest.entity.PostCallInterestAnalysisStatus;
import com.callmebaby.interest.repository.ChildInterestRepository;
import com.callmebaby.interest.repository.InterestRepository;
import com.callmebaby.interest.repository.PostCallInterestAnalysisCandidateRepository;
import com.callmebaby.interest.repository.PostCallInterestAnalysisRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** AI 후보와 분석 결과 저장 */
@Service
public class PostCallInterestCandidateWriter {
    private final ChildRepository childRepository;
    private final InterestRepository interestRepository;
    private final ChildInterestRepository childInterestRepository;
    private final PostCallInterestAnalysisRepository analysisRepository;
    private final PostCallInterestAnalysisCandidateRepository analysisCandidateRepository;

    /** 분석 결과 저장 구성 */
    public PostCallInterestCandidateWriter(
            ChildRepository childRepository,
            InterestRepository interestRepository,
            ChildInterestRepository childInterestRepository,
            PostCallInterestAnalysisRepository analysisRepository,
            PostCallInterestAnalysisCandidateRepository analysisCandidateRepository
    ) {
        this.childRepository = childRepository;
        this.interestRepository = interestRepository;
        this.childInterestRepository = childInterestRepository;
        this.analysisRepository = analysisRepository;
        this.analysisCandidateRepository = analysisCandidateRepository;
    }

    /** 분석 결과 원자 저장 */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public StoreResult store(
            Integer callRoomId,
            Integer childId,
            List<PostCallInterestCandidate> candidates
    ) {
        PostCallInterestAnalysis analysis = analysisRepository
                .findByCallRoomIdForUpdate(callRoomId)
                .filter(item -> item.getStatus() == PostCallInterestAnalysisStatus.RUNNING)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_REQUEST));
        if (!analysis.getCallRoom().getChild().getId().equals(childId)) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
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
        List<PostCallInterestAnalysisCandidate> analysisCandidates = new ArrayList<>();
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
            boolean rejected = analysis.isDismissed();
            additions.add(ChildInterest.create(
                    child,
                    interest,
                    ChildInterestSource.AI,
                    rejected ? ChildInterestStatus.REJECTED : ChildInterestStatus.PENDING,
                    candidate.score()
            ));
            analysisCandidates.add(PostCallInterestAnalysisCandidate.create(
                    analysis,
                    interest,
                    candidate.score(),
                    rejected
            ));
        }

        if (!additions.isEmpty()) {
            childInterestRepository.saveAll(additions);
            analysisCandidateRepository.saveAll(analysisCandidates);
        }
        analysis.succeed(java.time.Instant.now());
        if (analysis.isDismissed()) {
            analysis.review(java.time.Instant.now());
        }
        return new StoreResult(additions.size(), existingCount, missingCatalogCount);
    }

    /** 분석 저장 결과 */
    public record StoreResult(int storedCount, int existingCount, int missingCatalogCount) {
    }
}
