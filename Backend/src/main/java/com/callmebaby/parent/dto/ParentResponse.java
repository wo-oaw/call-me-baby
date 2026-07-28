package com.callmebaby.parent.dto;

import com.callmebaby.parent.entity.Parent;

public record ParentResponse(
        Integer id,
        String name,
        boolean accountStatus,
        String provider
) {
    public static ParentResponse from(Parent parent) {
        return from(parent, null);
    }

    public static ParentResponse from(Parent parent, String provider) {
        return new ParentResponse(
                parent.getId(),
                parent.getName(),
                parent.isAccountStatus(),
                provider
        );
    }
}
