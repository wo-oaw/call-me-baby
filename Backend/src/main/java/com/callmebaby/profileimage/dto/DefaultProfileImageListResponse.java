package com.callmebaby.profileimage.dto;

import java.util.List;

public record DefaultProfileImageListResponse(
        List<DefaultProfileImageResponse> items
) {
}
