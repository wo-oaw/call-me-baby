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
import com.callmebaby.interest.dto.ChildInterestListResponse;
import com.callmebaby.interest.dto.ChildInterestResponse;
import com.callmebaby.interest.dto.InterestListResponse;
import com.callmebaby.interest.dto.InterestResponse;
import com.callmebaby.interest.dto.InterestSuggestionDecision;
import com.callmebaby.interest.dto.InterestSuggestionDecisionRequest;
import com.callmebaby.interest.dto.InterestSuggestionListResponse;
import com.callmebaby.interest.dto.InterestSuggestionResponse;
import com.callmebaby.interest.dto.ReplaceInterestsRequest;
import com.callmebaby.interest.entity.ChildInterest;
import com.callmebaby.interest.entity.ChildInterestId;
import com.callmebaby.interest.entity.ChildInterestSource;
import com.callmebaby.interest.entity.ChildInterestStatus;
import com.callmebaby.interest.entity.Interest;
import com.callmebaby.interest.repository.ChildInterestRepository;
import com.callmebaby.interest.repository.InterestRepository;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class InterestService {
    private final InterestRepository interestRepository;
    private final ChildInterestRepository childInterestRepository;
    private final ChildRepository childRepository;
    private final ParentRepository parentRepository;

    public InterestService(
            InterestRepository interestRepository,
            ChildInterestRepository childInterestRepository,
            ChildRepository childRepository,
            ParentRepository parentRepository
    ) {
        this.interestRepository = interestRepository;
        this.childInterestRepository = childInterestRepository;
        this.childRepository = childRepository;
        this.parentRepository = parentRepository;
    }

    @Transactional(readOnly = true)
    public InterestListResponse getInterests(boolean defaultInterest, boolean active) {
        List<InterestResponse> items = interestRepository
                .findAllByDefaultInterestAndActiveOrderByIdAsc(defaultInterest, active)
                .stream()
                .map(InterestResponse::from)
                .toList();
        return new InterestListResponse(items);
    }

    @Transactional(readOnly = true)
    public ChildInterestListResponse getChildInterests(Integer parentId, Integer childId) {
        findActiveParent(parentId);
        Child child = findOwnedChild(parentId, childId);
        return toResponse(child.getId(), childInterestRepository.findAllByChild_IdOrderByInterest_IdAsc(childId));
    }

    @Transactional
    public ChildInterestListResponse replaceChildInterests(
            Integer parentId,
            Integer childId,
            ReplaceInterestsRequest request
    ) {
        findActiveParent(parentId);
        Child child = findOwnedChild(parentId, childId);
        Set<Integer> requestedIds = validateAndGetRequestedIds(request);

        List<Interest> activeInterests = interestRepository.findAllByIdInAndActiveTrue(requestedIds);
        if (activeInterests.size() != requestedIds.size()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        Map<Integer, Interest> interestsById = activeInterests.stream()
                .collect(Collectors.toMap(Interest::getId, interest -> interest));
        List<ChildInterest> existing = childInterestRepository
                .findAllByChild_IdOrderByInterest_IdAsc(childId);
        Map<Integer, ChildInterest> existingByInterestId = new HashMap<>();
        List<ChildInterest> toDelete = new ArrayList<>();

        for (ChildInterest childInterest : existing) {
            Integer interestId = childInterest.getInterest().getId();
            existingByInterestId.put(interestId, childInterest);
            if (requestedIds.contains(interestId)) {
                childInterest.approve();
            } else if (childInterest.getStatus() == ChildInterestStatus.ACTIVE) {
                toDelete.add(childInterest);
            }
        }

        if (!toDelete.isEmpty()) {
            childInterestRepository.deleteAll(toDelete);
        }

        List<ChildInterest> toCreate = requestedIds.stream()
                .filter(interestId -> !existingByInterestId.containsKey(interestId))
                .map(interestId -> ChildInterest.create(
                        child,
                        interestsById.get(interestId),
                        sourceOf(interestsById.get(interestId)),
                        ChildInterestStatus.ACTIVE
                ))
                .toList();
        childInterestRepository.saveAll(toCreate);
        childInterestRepository.flush();

        return getChildInterests(parentId, childId);
    }

    @Transactional(readOnly = true)
    public InterestSuggestionListResponse getInterestSuggestions(Integer parentId, Integer childId) {
        findActiveParent(parentId);
        Child child = findOwnedChild(parentId, childId);
        List<InterestSuggestionResponse> items = childInterestRepository
                .findAllByChild_IdAndSourceOrderByInterest_IdAsc(child.getId(), ChildInterestSource.AI)
                .stream()
                .map(InterestSuggestionResponse::from)
                .toList();
        return new InterestSuggestionListResponse(items);
    }

    @Transactional
    public InterestSuggestionResponse decideInterestSuggestion(
            Integer parentId,
            Integer childId,
            Integer interestId,
            InterestSuggestionDecisionRequest request
    ) {
        findActiveParent(parentId);
        Child child = findOwnedChild(parentId, childId);
        ChildInterest childInterest = childInterestRepository.findById(
                        new ChildInterestId(child.getId(), interestId)
                )
                .filter(candidate -> candidate.getSource() == ChildInterestSource.AI)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));

        if (childInterest.getStatus() != ChildInterestStatus.PENDING) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        if (request.decision() == InterestSuggestionDecision.APPROVE) {
            childInterest.approve();
        } else {
            childInterest.reject();
        }
        return InterestSuggestionResponse.from(childInterest);
    }

    private Set<Integer> validateAndGetRequestedIds(ReplaceInterestsRequest request) {
        Set<Integer> requestedIds = new HashSet<>(request.interestIds());
        if (requestedIds.size() != request.interestIds().size()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }
        return requestedIds;
    }

    private ChildInterestListResponse toResponse(Integer childId, List<ChildInterest> childInterests) {
        return new ChildInterestListResponse(
                childId,
                childInterests.stream().map(ChildInterestResponse::from).toList()
        );
    }

    private ChildInterestSource sourceOf(Interest interest) {
        return interest.isDefaultInterest() ? ChildInterestSource.DEFAULT : ChildInterestSource.USER;
    }

    private Parent findActiveParent(Integer parentId) {
        Parent parent = parentRepository.findById(parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (!parent.isAccountStatus()) {
            throw new BusinessException(ErrorCode.ACCOUNT_INACTIVE);
        }
        return parent;
    }

    private Child findOwnedChild(Integer parentId, Integer childId) {
        return childRepository.findByIdAndParent_Id(childId, parentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }
}
