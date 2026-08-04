package com.callmebaby.interest.controller;

import java.time.LocalDate;
import java.util.List;

import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.interest.entity.ChildInterest;
import com.callmebaby.interest.entity.ChildInterestId;
import com.callmebaby.interest.entity.ChildInterestSource;
import com.callmebaby.interest.entity.ChildInterestStatus;
import com.callmebaby.interest.entity.Interest;
import com.callmebaby.interest.repository.ChildInterestRepository;
import com.callmebaby.interest.repository.InterestRepository;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class InterestControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private ChildRepository childRepository;

    @Autowired
    private InterestRepository interestRepository;

    @Autowired
    private ChildInterestRepository childInterestRepository;

    @Test
    void requiresAuthenticationForInterestEndpoints() throws Exception {
        Parent parent = saveParent("Interest Authentication Parent");
        Child child = saveChild(parent, "Interest Child");

        assertUnauthorized(mockMvc.perform(get("/api/interests")));
        assertUnauthorized(mockMvc.perform(get("/api/children/{childId}/interests", child.getId())));
        assertUnauthorized(mockMvc.perform(put("/api/children/{childId}/interests", child.getId())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"interestIds\":[]}")
                .with(csrf())));
    }

    @Test
    void getsActiveDefaultInterestsByDefault() throws Exception {
        Parent parent = saveParent("Default Interest Parent");
        Interest activeDefault = saveInterest("Active Default", "Category", true);
        Interest inactiveDefault = saveInterest("Inactive Default", "Category", true);
        inactiveDefault.deactivate();
        interestRepository.saveAndFlush(inactiveDefault);
        saveInterest("Active Custom", "Category", false);

        String response = mockMvc.perform(get("/api/interests")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(response).contains("\"id\":" + activeDefault.getId());
        assertThat(response).contains("\"name\":\"Active Default\"");
        assertThat(response).doesNotContain("Inactive Default", "Active Custom");
    }

    @Test
    void exposesAiCatalogInterestsToFrontend() throws Exception {
        Parent parent = saveParent("Catalog Interest Parent");

        mockMvc.perform(get("/api/interests")
                        .param("default", "true")
                        .param("active", "true")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items[?(@.name == '공룡')].category")
                        .value("생명·자연·과학"))
                .andExpect(jsonPath("$.data.items[?(@.name == '로봇·코딩·AI')].category")
                        .value("디지털게임·기술"));
    }

    @Test
    void readsOnlyOwnedChildInterests() throws Exception {
        Parent requester = saveParent("Interest Requester");
        Parent owner = saveParent("Interest Owner");
        Child child = saveChild(owner, "Private Interest Child");
        Interest interest = saveInterest("Private Interest", "Category", true);
        saveChildInterest(child, interest, ChildInterestSource.DEFAULT, ChildInterestStatus.ACTIVE);

        mockMvc.perform(get("/api/children/{childId}/interests", child.getId())
                        .with(jwt().jwt(token -> token.subject(requester.getId().toString()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void replacesActiveInterestsAndPreservesAiHistory() throws Exception {
        Parent parent = saveParent("Interest Replace Parent");
        Child child = saveChild(parent, "Interest Replace Child");
        Interest removedActive = saveInterest("Removed Active", "Category", true);
        Interest keptActive = saveInterest("Kept Active", "Category", true);
        Interest pendingAi = saveInterest("Pending AI", "Category", true);
        Interest rejectedAi = saveInterest("Rejected AI", "Category", true);
        Interest added = saveInterest("Added Interest", "Category", false);

        saveChildInterest(child, removedActive, ChildInterestSource.DEFAULT, ChildInterestStatus.ACTIVE);
        saveChildInterest(child, keptActive, ChildInterestSource.DEFAULT, ChildInterestStatus.ACTIVE);
        saveChildInterest(child, pendingAi, ChildInterestSource.AI, ChildInterestStatus.PENDING);
        saveChildInterest(child, rejectedAi, ChildInterestSource.AI, ChildInterestStatus.REJECTED);

        mockMvc.perform(put("/api/children/{childId}/interests", child.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"interestIds\":[" + keptActive.getId() + "," + pendingAi.getId()
                                + "," + added.getId() + "]}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.childId").value(child.getId()))
                .andExpect(jsonPath("$.data.items.length()").value(4));

        assertThat(childInterestRepository.findById(new ChildInterestId(
                child.getId(), removedActive.getId()
        ))).isEmpty();
        assertThat(findChildInterest(child, keptActive).getStatus()).isEqualTo(ChildInterestStatus.ACTIVE);
        assertThat(findChildInterest(child, pendingAi).getStatus()).isEqualTo(ChildInterestStatus.ACTIVE);
        assertThat(findChildInterest(child, pendingAi).getSource()).isEqualTo(ChildInterestSource.AI);
        assertThat(findChildInterest(child, rejectedAi).getStatus()).isEqualTo(ChildInterestStatus.REJECTED);
        assertThat(findChildInterest(child, added).getSource()).isEqualTo(ChildInterestSource.USER);
    }

    @Test
    void allowsEmptyReplacementToRemoveActiveInterests() throws Exception {
        Parent parent = saveParent("Empty Interest Parent");
        Child child = saveChild(parent, "Empty Interest Child");
        Interest interest = saveInterest("Removable Interest", "Category", true);
        saveChildInterest(child, interest, ChildInterestSource.DEFAULT, ChildInterestStatus.ACTIVE);

        mockMvc.perform(put("/api/children/{childId}/interests", child.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"interestIds\":[]}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(0));

        assertThat(childInterestRepository.findAllByChild_IdOrderByInterest_IdAsc(child.getId())).isEmpty();
    }

    @Test
    void rejectsInactiveUnknownAndDuplicateInterestIds() throws Exception {
        Parent parent = saveParent("Interest Validation Parent");
        Child child = saveChild(parent, "Interest Validation Child");
        Interest inactive = saveInterest("Inactive Interest", "Category", true);
        inactive.deactivate();
        interestRepository.saveAndFlush(inactive);
        Interest active = saveInterest("Active Interest", "Category", true);

        mockMvc.perform(put("/api/children/{childId}/interests", child.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"interestIds\":[" + inactive.getId() + "]}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        mockMvc.perform(put("/api/children/{childId}/interests", child.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"interestIds\":[999999]}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        mockMvc.perform(put("/api/children/{childId}/interests", child.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"interestIds\":[" + active.getId() + "," + active.getId() + "]}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        assertThat(childInterestRepository.findAllByChild_IdOrderByInterest_IdAsc(child.getId())).isEmpty();
    }

    private void assertUnauthorized(ResultActions result) throws Exception {
        result.andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
    }

    private Parent saveParent(String name) {
        return parentRepository.saveAndFlush(Parent.create(name));
    }

    private Child saveChild(Parent parent, String name) {
        return childRepository.saveAndFlush(Child.create(
                parent,
                name,
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
    }

    private Interest saveInterest(String name, String category, boolean defaultInterest) {
        return interestRepository.saveAndFlush(Interest.create(name, category, defaultInterest));
    }

    private ChildInterest saveChildInterest(
            Child child,
            Interest interest,
            ChildInterestSource source,
            ChildInterestStatus status
    ) {
        return childInterestRepository.saveAndFlush(ChildInterest.create(child, interest, source, status));
    }

    private ChildInterest findChildInterest(Child child, Interest interest) {
        return childInterestRepository.findById(new ChildInterestId(
                child.getId(), interest.getId()
        )).orElseThrow();
    }
}
