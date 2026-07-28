package com.callmebaby.parent.dto;

import com.callmebaby.parent.entity.Parent;

public record ParentResponse(
        Integer id,
        String name,
        boolean accountStatus
) {
    public static ParentResponse from(Parent parent) {
        return new ParentResponse(
                parent.getId(),
                parent.getName(),
                parent.isAccountStatus()
        );
    }
}
