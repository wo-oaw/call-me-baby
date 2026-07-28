package com.callmebaby.interest.dto;

import com.callmebaby.interest.entity.Interest;

public record InterestResponse(
        Integer id,
        String name,
        String category,
        boolean isDefault,
        boolean isActive
) {
    public static InterestResponse from(Interest interest) {
        return new InterestResponse(
                interest.getId(),
                interest.getName(),
                interest.getCategory(),
                interest.isDefaultInterest(),
                interest.isActive()
        );
    }
}
