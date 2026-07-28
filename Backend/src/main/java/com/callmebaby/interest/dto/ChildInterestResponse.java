package com.callmebaby.interest.dto;

import com.callmebaby.interest.entity.ChildInterest;

public record ChildInterestResponse(
        Integer id,
        String name,
        String category,
        String source,
        String status
) {
    public static ChildInterestResponse from(ChildInterest childInterest) {
        return new ChildInterestResponse(
                childInterest.getInterest().getId(),
                childInterest.getInterest().getName(),
                childInterest.getInterest().getCategory(),
                childInterest.getSource().name(),
                childInterest.getStatus().name()
        );
    }
}
