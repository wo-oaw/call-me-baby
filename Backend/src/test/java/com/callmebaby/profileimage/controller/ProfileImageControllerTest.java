package com.callmebaby.profileimage.controller;

import java.time.Instant;
import java.util.List;

import com.callmebaby.profileimage.dto.DefaultProfileImageListResponse;
import com.callmebaby.profileimage.dto.DefaultProfileImageResponse;
import com.callmebaby.profileimage.service.ProfileImageService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class ProfileImageControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ProfileImageService profileImageService;

    @Test
    void rejectsUnauthenticatedDefaultProfileImageRequest() throws Exception {
        mockMvc.perform(get("/api/profile-images/defaults"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
    }

    @Test
    void getsDefaultProfileImages() throws Exception {
        when(profileImageService.getDefaultProfileImages()).thenReturn(new DefaultProfileImageListResponse(List.of(
                new DefaultProfileImageResponse(
                        "profiles/default/profile-image-01.png",
                        "https://example.com/profiles/default/profile-image-01.png?X-Amz-Expires=300",
                        Instant.parse("2026-07-29T00:05:00Z")
                )
        )));

        mockMvc.perform(get("/api/profile-images/defaults")
                        .with(jwt().jwt(token -> token.subject("1"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].profileImageKey").value("profiles/default/profile-image-01.png"))
                .andExpect(jsonPath("$.data.items[0].profileImageUrl").value("https://example.com/profiles/default/profile-image-01.png?X-Amz-Expires=300"))
                .andExpect(jsonPath("$.data.items[0].expiresAt").value("2026-07-29T00:05:00Z"));
    }
}
