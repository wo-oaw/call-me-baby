package com.callmebaby.parent.dto;

public record ParentProfileResponse(
        Integer id,
        String name,
        boolean accountStatus,
        String provider
) {
}
