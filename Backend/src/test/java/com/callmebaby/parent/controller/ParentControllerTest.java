package com.callmebaby.parent.controller;

import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import com.callmebaby.auth.dto.IssuedToken;
import com.callmebaby.auth.service.RefreshTokenService;
import com.callmebaby.auth.service.AuthSessionService;
import com.callmebaby.social.entity.OAuthProvider;
import com.callmebaby.social.entity.SocialAccount;
import com.callmebaby.social.repository.SocialAccountRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class ParentControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private SocialAccountRepository socialAccountRepository;

    @Autowired
    private RefreshTokenService refreshTokenService;

    @MockitoBean
    private AuthSessionService authSessionService;

    @org.junit.jupiter.api.BeforeEach
    void allowActiveSessionInControllerTest() {
        when(authSessionService.isCurrent(anyInt(), anyString())).thenReturn(true);
    }

    @Test
    void getsMyProfileFromAuthenticatedParentId() throws Exception {
        Parent parent = parentRepository.save(Parent.create("조회 전 이름"));
        socialAccountRepository.save(SocialAccount.create(parent, OAuthProvider.KAKAO, "parent-profile-kakao"));

        mockMvc.perform(get("/api/parents/me")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.id").value(parent.getId()))
                .andExpect(jsonPath("$.data.name").value("조회 전 이름"))
                .andExpect(jsonPath("$.data.accountStatus").value(true))
                .andExpect(jsonPath("$.data.provider").value("kakao"));
    }

    @Test
    void updatesMyProfile() throws Exception {
        Parent parent = parentRepository.save(Parent.create("수정 전 이름"));

        mockMvc.perform(patch("/api/parents/me")
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"수정 후 이름\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.id").value(parent.getId()))
                .andExpect(jsonPath("$.data.name").value("수정 후 이름"));

        assertThat(parentRepository.findById(parent.getId()).orElseThrow().getName())
                .isEqualTo("수정 후 이름");
    }

    @Test
    void rejectsBlankProfileName() throws Exception {
        Parent parent = parentRepository.save(Parent.create("유효한 이름"));

        mockMvc.perform(patch("/api/parents/me")
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"   \"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void requiresAuthenticationForEveryParentEndpoint() throws Exception {
        mockMvc.perform(get("/api/parents/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));

        mockMvc.perform(patch("/api/parents/me")
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"인증 필요\"}")
                        .with(csrf()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));

        mockMvc.perform(delete("/api/parents/me").with(csrf()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
    }

    @Test
    void readsAndUpdatesOnlyTheAuthenticatedParent() throws Exception {
        Parent currentParent = parentRepository.save(Parent.create("현재 부모"));
        Parent otherParent = parentRepository.save(Parent.create("다른 부모"));

        mockMvc.perform(get("/api/parents/me")
                        .with(jwt().jwt(token -> token.subject(currentParent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(currentParent.getId()))
                .andExpect(jsonPath("$.data.name").value("현재 부모"));

        mockMvc.perform(patch("/api/parents/me")
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"현재 부모 수정\"}")
                        .with(jwt().jwt(token -> token.subject(currentParent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(currentParent.getId()))
                .andExpect(jsonPath("$.data.name").value("현재 부모 수정"));

        assertThat(parentRepository.findById(currentParent.getId()).orElseThrow().getName())
                .isEqualTo("현재 부모 수정");
        assertThat(parentRepository.findById(otherParent.getId()).orElseThrow().getName())
                .isEqualTo("다른 부모");
    }

    @Test
    void rejectsMalformedAuthenticatedParentId() throws Exception {
        mockMvc.perform(get("/api/parents/me")
                        .with(jwt().jwt(token -> token.subject("not-a-parent-id"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
    }

    @Test
    void deactivatesMyAccountAndRevokesAllRefreshTokens() throws Exception {
        Parent parent = parentRepository.save(Parent.create("탈퇴 부모"));
        Parent otherParent = parentRepository.save(Parent.create("탈퇴하지 않은 부모"));
        SocialAccount socialAccount = socialAccountRepository.save(
                SocialAccount.create(parent, OAuthProvider.NAVER, "withdraw-parent-naver")
        );
        IssuedToken issuedToken = refreshTokenService.issueFor(parent);

        mockMvc.perform(delete("/api/parents/me")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNoContent())
                .andExpect(header().string("Set-Cookie", containsString("Max-Age=0")));

        Parent deactivatedParent = parentRepository.findById(parent.getId()).orElseThrow();
        assertThat(deactivatedParent.isAccountStatus()).isFalse();
        assertThat(parentRepository.findById(otherParent.getId()).orElseThrow().isAccountStatus()).isTrue();
        assertThat(socialAccountRepository.findById(socialAccount.getId())).isEmpty();
        mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new jakarta.servlet.http.Cookie("refresh_token", issuedToken.refreshToken()))
                        .with(csrf()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("REFRESH_TOKEN_REUSED"));
    }

    @Test
    void repeatedAccountDeactivationIsIdempotent() throws Exception {
        Parent parent = parentRepository.save(Parent.create("중복 탈퇴 부모"));

        mockMvc.perform(delete("/api/parents/me")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNoContent());

        mockMvc.perform(delete("/api/parents/me")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNoContent());
    }

    @Test
    void rejectsProfileAccessForDeactivatedAccount() throws Exception {
        Parent parent = parentRepository.save(Parent.create("비활성 부모"));
        parent.deactivate();
        parentRepository.saveAndFlush(parent);

        mockMvc.perform(get("/api/parents/me")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("ACCOUNT_INACTIVE"));
    }
}
