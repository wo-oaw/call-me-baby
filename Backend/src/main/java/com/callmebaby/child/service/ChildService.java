package com.callmebaby.child.service;

import java.util.List;

import com.callmebaby.child.dto.ChildCreateRequest;
import com.callmebaby.child.dto.ChildListResponse;
import com.callmebaby.child.dto.ChildPatchRequest;
import com.callmebaby.child.dto.ChildResponse;
import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ChildService {
    private final ChildRepository childRepository;
    private final ParentRepository parentRepository;
    private final ChildCreationPolicy childCreationPolicy;

    public ChildService(
            ChildRepository childRepository,
            ParentRepository parentRepository,
            ChildCreationPolicy childCreationPolicy
    ) {
        this.childRepository = childRepository;
        this.parentRepository = parentRepository;
        this.childCreationPolicy = childCreationPolicy;
    }

    @Transactional(readOnly = true)
    public ChildListResponse getChildren(Integer parentId) {
        findActiveParent(parentId);
        List<ChildResponse> items = childRepository.findAllByParent_IdOrderByIdAsc(parentId)
                .stream()
                .map(ChildResponse::from)
                .toList();
        return new ChildListResponse(items);
    }

    @Transactional
    public ChildResponse createChild(Integer parentId, ChildCreateRequest request) {
        Parent parent = findActiveParent(parentId);
        childCreationPolicy.validateCanCreate(parentId);

        Child child = Child.create(
                parent,
                request.name(),
                request.birthDate(),
                request.gender(),
                request.profileImageKey()
        );
        return ChildResponse.from(childRepository.save(child));
    }

    @Transactional(readOnly = true)
    public ChildResponse getChild(Integer parentId, Integer childId) {
        findActiveParent(parentId);
        return ChildResponse.from(findOwnedChild(parentId, childId));
    }

    @Transactional
    public ChildResponse updateChild(Integer parentId, Integer childId, ChildPatchRequest request) {
        findActiveParent(parentId);
        if (request.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST);
        }

        Child child = findOwnedChild(parentId, childId);
        child.update(request.name(), request.birthDate(), request.gender(), request.profileImageKey());
        return ChildResponse.from(child);
    }

    @Transactional
    public void deleteChild(Integer parentId, Integer childId) {
        findActiveParent(parentId);
        childRepository.delete(findOwnedChild(parentId, childId));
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
