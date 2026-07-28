package com.callmebaby.auth.config;

import com.callmebaby.auth.service.JwtTokenService;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import com.callmebaby.social.entity.OAuthProvider;
import com.callmebaby.social.entity.SocialAccount;
import com.callmebaby.social.repository.SocialAccountRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class JwtSecurityIntegrationTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtTokenService jwtTokenService;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private SocialAccountRepository socialAccountRepository;

    @Test
    void rejectsMissingOrInvalidBearerTokenWithCommonUnauthorizedResponse() throws Exception {
        mockMvc.perform(get("/api/parents/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/parents/me")
                        .header("Authorization", "Bearer invalid-token"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
    }

    @Test
    void returnsCurrentParentAndProviderForValidBearerToken() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Google Parent"));
        socialAccountRepository.save(
                SocialAccount.create(parent, OAuthProvider.GOOGLE, "security-test-google-user")
        );
        String accessToken = jwtTokenService.issueAccessToken(parent.getId()).accessToken();

        mockMvc.perform(get("/api/parents/me")
                        .header("Authorization", "Bearer " + accessToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.id").value(parent.getId()))
                .andExpect(jsonPath("$.data.name").value("Google Parent"))
                .andExpect(jsonPath("$.data.accountStatus").value(true))
                .andExpect(jsonPath("$.data.provider").value("google"));
    }
}
