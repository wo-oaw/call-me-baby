package com.callmebaby.profileimage.controller;

import com.callmebaby.common.response.ApiResponse;
import com.callmebaby.profileimage.dto.DefaultProfileImageListResponse;
import com.callmebaby.profileimage.service.ProfileImageService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/profile-images")
public class ProfileImageController {
    private final ProfileImageService profileImageService;

    public ProfileImageController(ProfileImageService profileImageService) {
        this.profileImageService = profileImageService;
    }

    @GetMapping("/defaults")
    public ApiResponse<DefaultProfileImageListResponse> getDefaultProfileImages() {
        return ApiResponse.success(profileImageService.getDefaultProfileImages());
    }
}
