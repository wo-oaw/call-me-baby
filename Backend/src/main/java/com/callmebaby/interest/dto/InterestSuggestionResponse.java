package com.callmebaby.interest.dto;

import java.math.BigDecimal;

import com.callmebaby.interest.entity.ChildInterest;

public record InterestSuggestionResponse(
        Integer childId,
        Integer interestId,
        String name,
        String category,
        BigDecimal confidence,
        String status,
        String source
) {
    public static InterestSuggestionResponse from(ChildInterest childInterest) {
        return new InterestSuggestionResponse(
                childInterest.getChild().getId(),
                childInterest.getInterest().getId(),
                childInterest.getInterest().getName(),
                childInterest.getInterest().getCategory(),
                childInterest.getConfidence(),
                childInterest.getStatus().name(),
                childInterest.getSource().name()
        );
    }
}
