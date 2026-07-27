package com.callmebaby.child.service;

import java.util.Map;

import com.callmebaby.child.config.ChildProperties;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ChildCreationPolicy {
    private final ChildRepository childRepository;
    private final ChildProperties childProperties;

    public ChildCreationPolicy(
            ChildRepository childRepository,
            ChildProperties childProperties
    ) {
        this.childRepository = childRepository;
        this.childProperties = childProperties;
    }

    @Transactional(readOnly = true)
    public void validateCanCreate(Integer parentId) {
        long currentCount = childRepository.countByParent_Id(parentId);
        if (currentCount >= childProperties.maxCount()) {
            throw new BusinessException(
                    ErrorCode.CHILD_LIMIT_EXCEEDED,
                    Map.of(
                            "maxCount", childProperties.maxCount(),
                            "currentCount", currentCount
                    )
            );
        }
    }
}
