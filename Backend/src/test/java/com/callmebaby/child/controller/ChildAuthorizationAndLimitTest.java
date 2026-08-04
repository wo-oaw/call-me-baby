package com.callmebaby.child.controller;

import java.time.LocalDate;

import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class ChildAuthorizationAndLimitTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private ChildRepository childRepository;

    @Test
    void requiresAuthenticationForEveryChildEndpoint() throws Exception {
        Parent owner = saveParent("Child");
        Child child = saveChild(owner, "Child", LocalDate.of(2020, 1, 1));

        assertUnauthorized(mockMvc.perform(get("/api/children")));
        assertUnauthorized(mockMvc.perform(post("/api/children")
                .contentType(MediaType.APPLICATION_JSON)
                .content(createRequest("Created"))
                .with(csrf())));
        assertUnauthorized(mockMvc.perform(get("/api/children/{childId}", child.getId())));
        assertUnauthorized(mockMvc.perform(patch("/api/children/{childId}", child.getId())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Changed Without Authentication\"}")
                .with(csrf())));
        assertUnauthorized(mockMvc.perform(delete("/api/children/{childId}", child.getId())
                .with(csrf())));
    }

    @Test
    void cannotReadAnotherParentsChild() throws Exception {
        Parent requester = saveParent("Child");
        Parent owner = saveParent("Child");
        Child child = saveChild(owner, "Child", LocalDate.of(2019, 4, 3));

        mockMvc.perform(get("/api/children/{childId}", child.getId())
                        .with(jwt().jwt(token -> token.subject(requester.getId().toString()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void cannotUpdateOrDeleteAnotherParentsChild() throws Exception {
        Parent requester = saveParent("Child");
        Parent owner = saveParent("Child");
        Child child = saveChild(owner, "Child", LocalDate.of(2019, 4, 3));

        mockMvc.perform(patch("/api/children/{childId}", child.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Illegal\"}")
                        .with(jwt().jwt(token -> token.subject(requester.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));

        mockMvc.perform(delete("/api/children/{childId}", child.getId())
                        .with(jwt().jwt(token -> token.subject(requester.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));

        Child unchanged = childRepository.findById(child.getId()).orElseThrow();
        assertThat(unchanged.getName()).isEqualTo("Child");
        assertThat(unchanged.getParent().getId()).isEqualTo(owner.getId());
    }

    @Test
    void allowsFourthChildButRejectsFifthForTheSameParent() throws Exception {
        Parent parent = saveParent("Child");
        for (int index = 0; index < 3; index++) {
            saveChild(parent, "Child" + index, LocalDate.of(2020, 1, index + 1));
        }

        mockMvc.perform(post("/api/children")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createRequest("Child"))
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.name").value("Child"));

        assertThat(childRepository.countByParent_Id(parent.getId())).isEqualTo(4);

        mockMvc.perform(post("/api/children")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createRequest("Child"))
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("CHILD_LIMIT_EXCEEDED"))
                .andExpect(jsonPath("$.error.details.maxCount").value(4))
                .andExpect(jsonPath("$.error.details.currentCount").value(4));

        assertThat(childRepository.countByParent_Id(parent.getId())).isEqualTo(4);
    }

    @Test
    void appliesFourChildLimitPerParent() throws Exception {
        Parent fullParent = saveParent("Child");
        Parent otherParent = saveParent("Child");
        for (int index = 0; index < 4; index++) {
            saveChild(fullParent, "Child" + index, LocalDate.of(2020, 2, index + 1));
        }

        mockMvc.perform(post("/api/children")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createRequest("Child"))
                        .with(jwt().jwt(token -> token.subject(otherParent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.name").value("Child"));

        assertThat(childRepository.countByParent_Id(fullParent.getId())).isEqualTo(4);
        assertThat(childRepository.countByParent_Id(otherParent.getId())).isEqualTo(1);
    }

    private void assertUnauthorized(ResultActions result) throws Exception {
        result.andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
    }

    private Parent saveParent(String name) {
        return parentRepository.saveAndFlush(Parent.create(name));
    }

    private Child saveChild(Parent parent, String name, LocalDate birthDate) {
        return childRepository.saveAndFlush(Child.create(parent, name, birthDate, null, null));
    }

    private String createRequest(String name) {
        return "{\"name\":\"" + name + "\",\"birthDate\":\"2020-05-12\"}";
    }
}
