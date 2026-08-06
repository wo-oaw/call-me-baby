package com.callmebaby.auth.controller;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.callmebaby.auth.dto.IssuedToken;
import com.callmebaby.auth.service.RefreshTokenService;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class RefreshTokenControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private RefreshTokenService refreshTokenService;

    @MockitoBean
    private com.callmebaby.auth.service.AuthSessionService authSessionService;

    @org.junit.jupiter.api.BeforeEach
    void allowActiveSessionInControllerTest() {
        when(authSessionService.isCurrent(anyInt(), anyString())).thenReturn(true);
    }

    @Test
    void refreshRotatesCookieAndLogoutClearsIt() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Controller Test Parent"));
        IssuedToken issued = refreshTokenService.issueFor(parent);

        mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie("refresh_token", issued.refreshToken()))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.data.refreshTokenExpiresIn").value(1209600))
                .andExpect(header().string("Set-Cookie", org.hamcrest.Matchers.containsString("refresh_token=")));

        mockMvc.perform(post("/api/auth/logout")
                        .cookie(new Cookie("refresh_token", issued.refreshToken()))
                        .with(csrf()))
                .andExpect(status().isNoContent())
                .andExpect(header().string("Set-Cookie", org.hamcrest.Matchers.containsString("Max-Age=0")));
    }
}
