package com.callmebaby.parent.controller;

import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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

    @Test
    void getsMyProfileFromAuthenticatedParentId() throws Exception {
        Parent parent = parentRepository.save(Parent.create("조회 전 이름"));

        mockMvc.perform(get("/api/parents/me")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.id").value(parent.getId()))
                .andExpect(jsonPath("$.data.name").value("조회 전 이름"))
                .andExpect(jsonPath("$.data.accountStatus").value(true));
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
}
