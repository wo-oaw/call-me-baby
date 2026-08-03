package com.callmebaby.interest.service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.StreamSupport;

import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.conversation.AiTopicClient;
import com.callmebaby.interest.entity.ChildInterest;
import com.callmebaby.interest.entity.ChildInterestSource;
import com.callmebaby.interest.entity.ChildInterestStatus;
import com.callmebaby.interest.entity.Interest;
import com.callmebaby.interest.repository.ChildInterestRepository;
import com.callmebaby.interest.repository.InterestRepository;
import com.callmebaby.parent.entity.Parent;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 통화 후 관심사 후보 저장 테스트 */
class PostCallInterestCandidateWriterTest {
    private ChildRepository childRepository;
    private InterestRepository interestRepository;
    private ChildInterestRepository childInterestRepository;
    private PostCallInterestCandidateWriter writer;

    /** 테스트 대상 준비 */
    @BeforeEach
    void setUp() {
        childRepository = mock(ChildRepository.class);
        interestRepository = mock(InterestRepository.class);
        childInterestRepository = mock(ChildInterestRepository.class);
        writer = new PostCallInterestCandidateWriter(
                childRepository,
                interestRepository,
                childInterestRepository
        );
    }

    /** 활성 카탈로그 후보 저장 확인 */
    @Test
    @SuppressWarnings({"rawtypes", "unchecked"})
    void storesOnlyCandidatesFoundInActiveInterestCatalog() {
        Child child = child(7);
        Interest dinosaurs = interest(11, "공룡");
        when(childRepository.findById(7)).thenReturn(Optional.of(child));
        when(interestRepository.findAllByNameInAndActiveTrue(any()))
                .thenReturn(List.of(dinosaurs));
        when(childInterestRepository.findAllByChild_IdOrderByInterest_IdAsc(7))
                .thenReturn(List.of());

        PostCallInterestCandidateWriter.StoreResult result = writer.store(
                7,
                List.of(candidate("DINOSAURS", "공룡", "0.9"), candidate("SPACE", "우주", "0.7"))
        );

        ArgumentCaptor<Iterable<ChildInterest>> captor =
                (ArgumentCaptor) ArgumentCaptor.forClass(Iterable.class);
        verify(childInterestRepository).saveAll(captor.capture());
        List<ChildInterest> saved = StreamSupport.stream(
                captor.getValue().spliterator(),
                false
        ).toList();
        assertThat(saved).singleElement().satisfies(item -> {
            assertThat(item.getInterest().getName()).isEqualTo("공룡");
            assertThat(item.getSource()).isEqualTo(ChildInterestSource.AI);
            assertThat(item.getStatus()).isEqualTo(ChildInterestStatus.PENDING);
            assertThat(item.getConfidence()).isEqualByComparingTo("0.9");
        });
        assertThat(result.storedCount()).isEqualTo(1);
        assertThat(result.existingCount()).isZero();
        assertThat(result.missingCatalogCount()).isEqualTo(1);
        assertThat(result.storedCandidates()).singleElement().satisfies(item -> {
            assertThat(item.interestId()).isEqualTo(11);
            assertThat(item.name()).isEqualTo("공룡");
        });
    }

    /** 기존 부모 결정 보존 확인 */
    @Test
    void preservesExistingParentDecisionWithoutOverwriting() {
        Child child = child(7);
        Interest dinosaurs = interest(11, "공룡");
        ChildInterest rejected = ChildInterest.create(
                child,
                dinosaurs,
                ChildInterestSource.AI,
                ChildInterestStatus.REJECTED,
                new BigDecimal("0.6")
        );
        when(childRepository.findById(7)).thenReturn(Optional.of(child));
        when(interestRepository.findAllByNameInAndActiveTrue(any()))
                .thenReturn(List.of(dinosaurs));
        when(childInterestRepository.findAllByChild_IdOrderByInterest_IdAsc(7))
                .thenReturn(List.of(rejected));

        PostCallInterestCandidateWriter.StoreResult result = writer.store(
                7,
                List.of(candidate("DINOSAURS", "공룡", "0.95"))
        );

        verify(childInterestRepository, never()).saveAll(any());
        assertThat(rejected.getStatus()).isEqualTo(ChildInterestStatus.REJECTED);
        assertThat(rejected.getConfidence()).isEqualByComparingTo("0.6");
        assertThat(result.existingCount()).isEqualTo(1);
        assertThat(result.storedCandidates()).isEmpty();
    }

    /** 부모 선택 일괄 반영 확인 */
    @Test
    void appliesSelectedAndRejectedCandidates() {
        Child child = child(7);
        Interest dinosaurs = interest(11, "공룡");
        Interest space = interest(12, "우주");
        ChildInterest first = pending(child, dinosaurs);
        ChildInterest second = pending(child, space);
        when(childInterestRepository.findAllByChild_IdOrderByInterest_IdAsc(7))
                .thenReturn(List.of(first, second));

        writer.decide(7, Set.of(11, 12), Set.of(11));

        assertThat(first.getStatus()).isEqualTo(ChildInterestStatus.ACTIVE);
        assertThat(second.getStatus()).isEqualTo(ChildInterestStatus.REJECTED);
    }

    /** 아이 테스트 데이터 생성 */
    private Child child(Integer id) {
        Parent parent = Parent.create("Parent");
        ReflectionTestUtils.setField(parent, "id", 1);
        Child child = Child.create(parent, "Child", LocalDate.of(2020, 1, 1), null, null);
        ReflectionTestUtils.setField(child, "id", id);
        return child;
    }

    /** 관심사 테스트 데이터 생성 */
    private Interest interest(Integer id, String name) {
        Interest interest = Interest.create(name, "생명·자연·과학", true);
        ReflectionTestUtils.setField(interest, "id", id);
        return interest;
    }

    /** 대기 후보 테스트 데이터 생성 */
    private ChildInterest pending(Child child, Interest interest) {
        return ChildInterest.create(
                child,
                interest,
                ChildInterestSource.AI,
                ChildInterestStatus.PENDING,
                new BigDecimal("0.9")
        );
    }

    /** AI 후보 테스트 데이터 생성 */
    private AiTopicClient.PostCallInterestCandidate candidate(String topicKey, String name, String score) {
        return new AiTopicClient.PostCallInterestCandidate(
                topicKey,
                name,
                "생명·자연·과학",
                new BigDecimal(score),
                "post-call-interest-score-v1",
                1,
                List.of("PARENT_CONTINUE")
        );
    }
}
