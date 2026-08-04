package com.callmebaby.interest.controller;

import java.math.BigDecimal;
import java.time.LocalDate;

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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class InterestSuggestionControllerTest {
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
    void requiresAuthenticationForSuggestionEndpoints() throws Exception {
        Parent parent = saveParent("Suggestion Authentication Parent");
        Child child = saveChild(parent, "Suggestion Child");

        assertUnauthorized(mockMvc.perform(get("/api/children/{childId}/interest-suggestions", child.getId())));
        assertUnauthorized(mockMvc.perform(patch(
                        "/api/children/{childId}/interest-suggestions/{interestId}",
                        child.getId(),
                        1
                )
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"decision\":\"APPROVE\"}")
                .with(csrf())));
    }

    @Test
    void getsOnlyAiSuggestionsForOwnedChild() throws Exception {
        Parent parent = saveParent("Suggestion Read Parent");
        Child child = saveChild(parent, "Suggestion Read Child");
        Interest pending = saveInterest("AI Pending Suggestion");
        Interest rejected = saveInterest("AI Rejected Suggestion");
        Interest userInterest = saveInterest("User Interest");
        saveChildInterest(child, pending, ChildInterestSource.AI, ChildInterestStatus.PENDING, BigDecimal.valueOf(0.87));
        saveChildInterest(child, rejected, ChildInterestSource.AI, ChildInterestStatus.REJECTED);
        saveChildInterest(child, userInterest, ChildInterestSource.USER, ChildInterestStatus.ACTIVE);

        String response = mockMvc.perform(get(
                        "/api/children/{childId}/interest-suggestions", child.getId()
                )
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items.length()").value(2))
                .andExpect(jsonPath("$.data.items[0].childId").value(child.getId()))
                .andExpect(jsonPath("$.data.items[0].source").value("AI"))
                .andExpect(jsonPath("$.data.items[0].confidence").value(0.87))
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(response).contains("AI Pending Suggestion", "AI Rejected Suggestion");
        assertThat(response).doesNotContain("User Interest");
    }

    @Test
    void approvesPendingAiSuggestion() throws Exception {
        Parent parent = saveParent("Suggestion Approve Parent");
        Child child = saveChild(parent, "Suggestion Approve Child");
        Interest interest = saveInterest("Approve Suggestion");
        saveChildInterest(child, interest, ChildInterestSource.AI, ChildInterestStatus.PENDING);

        mockMvc.perform(patch(
                        "/api/children/{childId}/interest-suggestions/{interestId}",
                        child.getId(),
                        interest.getId()
                )
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVE\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.childId").value(child.getId()))
                .andExpect(jsonPath("$.data.interestId").value(interest.getId()))
                .andExpect(jsonPath("$.data.status").value("ACTIVE"))
                .andExpect(jsonPath("$.data.source").value("AI"));

        assertThat(findChildInterest(child, interest).getStatus()).isEqualTo(ChildInterestStatus.ACTIVE);
    }

    @Test
    void rejectsPendingAiSuggestion() throws Exception {
        Parent parent = saveParent("Suggestion Reject Parent");
        Child child = saveChild(parent, "Suggestion Reject Child");
        Interest interest = saveInterest("Reject Suggestion");
        saveChildInterest(child, interest, ChildInterestSource.AI, ChildInterestStatus.PENDING);

        mockMvc.perform(patch(
                        "/api/children/{childId}/interest-suggestions/{interestId}",
                        child.getId(),
                        interest.getId()
                )
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"REJECT\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("REJECTED"));

        assertThat(findChildInterest(child, interest).getStatus()).isEqualTo(ChildInterestStatus.REJECTED);
    }

    @Test
    void cannotReadOrDecideAnotherParentsSuggestion() throws Exception {
        Parent requester = saveParent("Suggestion Requester");
        Parent owner = saveParent("Suggestion Owner");
        Child child = saveChild(owner, "Private Suggestion Child");
        Interest interest = saveInterest("Private Suggestion");
        saveChildInterest(child, interest, ChildInterestSource.AI, ChildInterestStatus.PENDING);

        mockMvc.perform(get("/api/children/{childId}/interest-suggestions", child.getId())
                        .with(jwt().jwt(token -> token.subject(requester.getId().toString()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));

        mockMvc.perform(patch(
                        "/api/children/{childId}/interest-suggestions/{interestId}",
                        child.getId(),
                        interest.getId()
                )
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVE\"}")
                        .with(jwt().jwt(token -> token.subject(requester.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));

        assertThat(findChildInterest(child, interest).getStatus()).isEqualTo(ChildInterestStatus.PENDING);
    }

    @Test
    void rejectsInvalidSuggestionDecisionStateOrSource() throws Exception {
        Parent parent = saveParent("Suggestion State Parent");
        Child child = saveChild(parent, "Suggestion State Child");
        Interest activeAi = saveInterest("Handled AI Suggestion");
        Interest userInterest = saveInterest("Handled User Interest");
        saveChildInterest(child, activeAi, ChildInterestSource.AI, ChildInterestStatus.ACTIVE);
        saveChildInterest(child, userInterest, ChildInterestSource.USER, ChildInterestStatus.PENDING);

        mockMvc.perform(patch(
                        "/api/children/{childId}/interest-suggestions/{interestId}",
                        child.getId(),
                        activeAi.getId()
                )
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"REJECT\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        mockMvc.perform(patch(
                        "/api/children/{childId}/interest-suggestions/{interestId}",
                        child.getId(),
                        userInterest.getId()
                )
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVE\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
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

    private Interest saveInterest(String name) {
        return interestRepository.saveAndFlush(Interest.create(name, "AI", true));
    }

    private ChildInterest saveChildInterest(
            Child child,
            Interest interest,
            ChildInterestSource source,
            ChildInterestStatus status
    ) {
        return saveChildInterest(child, interest, source, status, null);
    }

    private ChildInterest saveChildInterest(
            Child child,
            Interest interest,
            ChildInterestSource source,
            ChildInterestStatus status,
            BigDecimal confidence
    ) {
        return childInterestRepository.saveAndFlush(
                ChildInterest.create(child, interest, source, status, confidence)
        );
    }

    private ChildInterest findChildInterest(Child child, Interest interest) {
        return childInterestRepository.findById(new ChildInterestId(
                child.getId(), interest.getId()
        )).orElseThrow();
    }
}
