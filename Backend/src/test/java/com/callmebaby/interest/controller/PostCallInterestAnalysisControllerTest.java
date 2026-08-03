package com.callmebaby.interest.controller;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import com.callmebaby.interest.dto.PostCallInterestAnalysisCandidateResponse;
import com.callmebaby.interest.dto.PostCallInterestAnalysisResponse;
import com.callmebaby.interest.dto.PostCallInterestDecisionRequest;
import com.callmebaby.interest.service.PostCallInterestAnalysisService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** 통화 후 관심사 분석 API 테스트 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class PostCallInterestAnalysisControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private PostCallInterestAnalysisService analysisService;

    /** 분석 상태 조회 확인 */
    @Test
    void getsCurrentCallCandidates() throws Exception {
        when(analysisService.get(1, 15)).thenReturn(response(false, false));

        mockMvc.perform(get("/api/call-rooms/{callRoomId}/interest-analysis", 15)
                        .with(jwt().jwt(token -> token.subject("1"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.candidates.length()").value(2))
                .andExpect(jsonPath("$.data.reviewed").value(false));

        verify(analysisService).get(1, 15);
    }

    /** 분석 후보 결정 확인 */
    @Test
    void decidesCurrentCallCandidates() throws Exception {
        when(analysisService.decide(1, 15, new PostCallInterestDecisionRequest(List.of(11))))
                .thenReturn(response(false, true));

        mockMvc.perform(put("/api/call-rooms/{callRoomId}/interest-analysis/decision", 15)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"selectedInterestIds\":[11]}")
                        .with(jwt().jwt(token -> token.subject("1")))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.reviewed").value(true));

        verify(analysisService).decide(1, 15, new PostCallInterestDecisionRequest(List.of(11)));
    }

    /** 분석 화면 종료 확인 */
    @Test
    void dismissesCurrentCallCandidates() throws Exception {
        when(analysisService.dismiss(1, 15)).thenReturn(response(true, true));

        mockMvc.perform(post("/api/call-rooms/{callRoomId}/interest-analysis/dismiss", 15)
                        .with(jwt().jwt(token -> token.subject("1")))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.dismissed").value(true))
                .andExpect(jsonPath("$.data.reviewed").value(true));

        verify(analysisService).dismiss(1, 15);
    }

    /** 분석 응답 생성 */
    private PostCallInterestAnalysisResponse response(boolean dismissed, boolean reviewed) {
        Instant requestedAt = Instant.parse("2026-08-03T00:00:00Z");
        return new PostCallInterestAnalysisResponse(
                15,
                7,
                "SUCCEEDED",
                null,
                dismissed,
                reviewed,
                requestedAt,
                requestedAt.plusSeconds(1),
                requestedAt.plusSeconds(2),
                List.of(
                        candidate(11, "공룡"),
                        candidate(12, "우주")
                )
        );
    }

    /** 분석 후보 응답 생성 */
    private PostCallInterestAnalysisCandidateResponse candidate(Integer interestId, String name) {
        return new PostCallInterestAnalysisCandidateResponse(
                interestId,
                name,
                "과학",
                new BigDecimal("0.9"),
                null
        );
    }
}
