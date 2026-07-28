package com.callmebaby.interest.dto;

import java.util.List;

public record ChildInterestListResponse(
        Integer childId,
        List<ChildInterestResponse> items
) {
}
