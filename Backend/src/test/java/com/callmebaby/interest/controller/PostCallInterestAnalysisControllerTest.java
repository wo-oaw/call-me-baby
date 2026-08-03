package com.callmebaby.interest.controller;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.interest.entity.ChildInterest;
import com.callmebaby.interest.entity.ChildInterestId;
import com.callmebaby.interest.entity.ChildInterestSource;
import com.callmebaby.interest.entity.ChildInterestStatus;
import com.callmebaby.interest.entity.Interest;
import com.callmebaby.interest.entity.PostCallInterestAnalysis;
import com.callmebaby.interest.entity.PostCallInterestAnalysisCandidate;
import com.callmebaby.interest.repository.ChildInterestRepository;
import com.callmebaby.interest.repository.InterestRepository;
import com.callmebaby.interest.repository.PostCallInterestAnalysisCandidateRepository;
import com.callmebaby.interest.repository.PostCallInterestAnalysisRepository;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** 통화 후 관심사 분석 API 통합 테스트 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
@Transactional
class PostCallInterestAnalysisControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private ChildRepository childRepository;

    @Autowired
    private CallRoomRepository callRoomRepository;

    @Autowired
    private InterestRepository interestRepository;

    @Autowired
    private ChildInterestRepository childInterestRepository;

    @Autowired
    private PostCallInterestAnalysisRepository analysisRepository;

    @Autowired
    private PostCallInterestAnalysisCandidateRepository candidateRepository;

    /** 통화별 후보 조회와 일괄 결정 확인 */
    @Test
    void getsAndDecidesCurrentCallCandidates() throws Exception {
        TestData data = saveSucceededAnalysis();

        mockMvc.perform(get("/api/call-rooms/{callRoomId}/interest-analysis", data.callRoom().getId())
                        .with(jwt().jwt(token -> token.subject(data.parent().getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.candidates.length()").value(2))
                .andExpect(jsonPath("$.data.reviewed").value(false));

        mockMvc.perform(put(
                        "/api/call-rooms/{callRoomId}/interest-analysis/decision",
                        data.callRoom().getId()
                )
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"selectedInterestIds\":[" + data.first().getId() + "]}")
                        .with(jwt().jwt(token -> token.subject(data.parent().getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.reviewed").value(true))
                .andExpect(jsonPath("$.data.candidates[0].decision").value("APPROVED"))
                .andExpect(jsonPath("$.data.candidates[1].decision").value("REJECTED"));

        assertThat(findChildInterest(data.child(), data.first()).getStatus())
                .isEqualTo(ChildInterestStatus.ACTIVE);
        assertThat(findChildInterest(data.child(), data.second()).getStatus())
                .isEqualTo(ChildInterestStatus.REJECTED);
    }

    /** 다른 부모 분석 접근 차단 확인 */
    @Test
    void blocksAnotherParent() throws Exception {
        TestData data = saveSucceededAnalysis();
        Parent requester = parentRepository.saveAndFlush(Parent.create("Requester"));

        mockMvc.perform(get("/api/call-rooms/{callRoomId}/interest-analysis", data.callRoom().getId())
                        .with(jwt().jwt(token -> token.subject(requester.getId().toString()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    /** 화면 종료 후보 정리 확인 */
    @Test
    void rejectsCandidatesWhenDismissed() throws Exception {
        TestData data = saveSucceededAnalysis();

        mockMvc.perform(post(
                        "/api/call-rooms/{callRoomId}/interest-analysis/dismiss",
                        data.callRoom().getId()
                )
                        .with(jwt().jwt(token -> token.subject(data.parent().getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.dismissed").value(true))
                .andExpect(jsonPath("$.data.reviewed").value(true));

        assertThat(findChildInterest(data.child(), data.first()).getStatus())
                .isEqualTo(ChildInterestStatus.REJECTED);
        assertThat(findChildInterest(data.child(), data.second()).getStatus())
                .isEqualTo(ChildInterestStatus.REJECTED);
    }

    /** 성공 분석 데이터 생성 */
    private TestData saveSucceededAnalysis() {
        Parent parent = parentRepository.saveAndFlush(Parent.create("Analysis Parent"));
        Child child = childRepository.saveAndFlush(Child.create(
                parent,
                "Analysis Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.saveAndFlush(CallRoom.create(child));
        Interest first = interestRepository.saveAndFlush(Interest.create("분석 공룡", "과학", true));
        Interest second = interestRepository.saveAndFlush(Interest.create("분석 우주", "과학", true));

        PostCallInterestAnalysis analysis = PostCallInterestAnalysis.pending(callRoom, Instant.now());
        analysis.start(Instant.now());
        analysis.succeed(Instant.now());
        analysisRepository.saveAndFlush(analysis);

        childInterestRepository.saveAllAndFlush(java.util.List.of(
                ChildInterest.create(
                        child,
                        first,
                        ChildInterestSource.AI,
                        ChildInterestStatus.PENDING,
                        new BigDecimal("0.9000")
                ),
                ChildInterest.create(
                        child,
                        second,
                        ChildInterestSource.AI,
                        ChildInterestStatus.PENDING,
                        new BigDecimal("0.8000")
                )
        ));
        candidateRepository.saveAllAndFlush(java.util.List.of(
                PostCallInterestAnalysisCandidate.create(
                        analysis,
                        first,
                        new BigDecimal("0.9000"),
                        false
                ),
                PostCallInterestAnalysisCandidate.create(
                        analysis,
                        second,
                        new BigDecimal("0.8000"),
                        false
                )
        ));
        return new TestData(parent, child, callRoom, first, second);
    }

    /** 아이 관심사 조회 */
    private ChildInterest findChildInterest(Child child, Interest interest) {
        return childInterestRepository.findById(new ChildInterestId(child.getId(), interest.getId()))
                .orElseThrow();
    }

    /** 분석 테스트 데이터 */
    private record TestData(
            Parent parent,
            Child child,
            CallRoom callRoom,
            Interest first,
            Interest second
    ) {
    }
}
