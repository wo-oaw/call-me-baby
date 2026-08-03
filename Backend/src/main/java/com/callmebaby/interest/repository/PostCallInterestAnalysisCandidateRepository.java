package com.callmebaby.interest.repository;

import java.util.List;

import com.callmebaby.interest.entity.PostCallInterestAnalysisCandidate;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

/** 통화 후 관심사 분석 후보 저장소 */
public interface PostCallInterestAnalysisCandidateRepository
        extends JpaRepository<PostCallInterestAnalysisCandidate, Long> {

    /** 분석별 후보 조회 */
    @EntityGraph(attributePaths = "interest")
    List<PostCallInterestAnalysisCandidate> findAllByAnalysis_IdOrderByInterest_IdAsc(Long analysisId);
}
