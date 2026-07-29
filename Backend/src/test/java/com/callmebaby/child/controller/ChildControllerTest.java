package com.callmebaby.child.controller;

import java.time.LocalDate;

import com.callmebaby.child.entity.Child;
import com.callmebaby.child.entity.Gender;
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
class ChildControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private ChildRepository childRepository;

    @Test
    void rejectsUnauthenticatedChildListRequest() throws Exception {
        mockMvc.perform(get("/api/children"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
    }

    @Test
    void getsOnlyAuthenticatedParentsChildren() throws Exception {
        Parent parent = saveParent("Child List Parent");
        Parent otherParent = saveParent("Other List Parent");
        Child child = saveChild(parent, "My Child", LocalDate.of(2020, 1, 1));
        saveChild(otherParent, "Other Child", LocalDate.of(2021, 1, 1));

        mockMvc.perform(get("/api/children")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value(child.getId()))
                .andExpect(jsonPath("$.data.items[0].name").value("My Child"));
    }

    @Test
    void createsChildForAuthenticatedParent() throws Exception {
        Parent parent = saveParent("Child Create Parent");

        mockMvc.perform(post("/api/children")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Created Child",
                                  "birthDate": "2020-05-12",
                                  "gender": "FEMALE",
                                  "profileImageKey": "children/created.png"
                                }
                                """)
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.id").isNumber())
                .andExpect(jsonPath("$.data.name").value("Created Child"))
                .andExpect(jsonPath("$.data.birthDate").value("2020-05-12"))
                .andExpect(jsonPath("$.data.gender").value("FEMALE"))
                .andExpect(jsonPath("$.data.profileImageKey").value("children/created.png"));
    }

    @Test
    void rejectsFifthChildForSameParent() throws Exception {
        Parent parent = saveParent("Child Limit Parent");
        for (int index = 0; index < 4; index++) {
            saveChild(parent, "Existing Child " + index, LocalDate.of(2020, 1, index + 1));
        }

        mockMvc.perform(post("/api/children")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Fifth Child",
                                  "birthDate": "2020-05-12"
                                }
                                """)
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("CHILD_LIMIT_EXCEEDED"));
    }

    @Test
    void rejectsInvalidCreateRequest() throws Exception {
        Parent parent = saveParent("Child Validation Parent");

        mockMvc.perform(post("/api/children")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\" \",\"birthDate\":\"2099-01-01\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void getsChildDetailWhenOwnedByParent() throws Exception {
        Parent parent = saveParent("Child Detail Parent");
        Child child = saveChild(parent, "Detail Child", LocalDate.of(2019, 4, 3));

        mockMvc.perform(get("/api/children/{childId}", child.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.id").value(child.getId()))
                .andExpect(jsonPath("$.data.name").value("Detail Child"));
    }

    @Test
    void rejectsAnotherParentsChildDetail() throws Exception {
        Parent parent = saveParent("Child Detail Requester");
        Parent owner = saveParent("Child Detail Owner");
        Child child = saveChild(owner, "Private Child", LocalDate.of(2019, 4, 3));

        mockMvc.perform(get("/api/children/{childId}", child.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void updatesOwnedChild() throws Exception {
        Parent parent = saveParent("Child Update Parent");
        Child child = saveChild(parent, "Before Update", LocalDate.of(2019, 4, 3));

        mockMvc.perform(patch("/api/children/{childId}", child.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "After Update",
                                  "gender": "MALE"
                                }
                                """)
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.name").value("After Update"))
                .andExpect(jsonPath("$.data.birthDate").value("2019-04-03"))
                .andExpect(jsonPath("$.data.gender").value("MALE"));

        Child updated = childRepository.findById(child.getId()).orElseThrow();
        assertThat(updated.getName()).isEqualTo("After Update");
        assertThat(updated.getGender()).isEqualTo(Gender.MALE);
    }

    @Test
    void rejectsEmptyPatchRequest() throws Exception {
        Parent parent = saveParent("Child Empty Patch Parent");
        Child child = saveChild(parent, "Patch Child", LocalDate.of(2019, 4, 3));

        mockMvc.perform(patch("/api/children/{childId}", child.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void rejectsAnotherParentsChildUpdate() throws Exception {
        Parent parent = saveParent("Child Update Requester");
        Parent owner = saveParent("Child Update Owner");
        Child child = saveChild(owner, "Private Child", LocalDate.of(2019, 4, 3));

        mockMvc.perform(patch("/api/children/{childId}", child.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Illegal Update\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void deletesOwnedChild() throws Exception {
        Parent parent = saveParent("Child Delete Parent");
        Child child = saveChild(parent, "Delete Child", LocalDate.of(2019, 4, 3));

        mockMvc.perform(delete("/api/children/{childId}", child.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNoContent());

        assertThat(childRepository.findById(child.getId())).isEmpty();
    }

    @Test
    void rejectsAnotherParentsChildDelete() throws Exception {
        Parent parent = saveParent("Child Delete Requester");
        Parent owner = saveParent("Child Delete Owner");
        Child child = saveChild(owner, "Private Child", LocalDate.of(2019, 4, 3));

        mockMvc.perform(delete("/api/children/{childId}", child.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));

        assertThat(childRepository.findById(child.getId())).isPresent();
    }

    private Parent saveParent(String name) {
        return parentRepository.saveAndFlush(Parent.create(name));
    }

    private Child saveChild(Parent parent, String name, LocalDate birthDate) {
        return childRepository.saveAndFlush(Child.create(parent, name, birthDate, null, null));
    }
}
