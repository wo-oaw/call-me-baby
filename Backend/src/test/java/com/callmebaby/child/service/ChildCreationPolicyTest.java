package com.callmebaby.child.service;

import java.time.LocalDate;

import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("dev")
class ChildCreationPolicyTest {
    @Autowired
    private ChildCreationPolicy childCreationPolicy;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private ChildRepository childRepository;

    @Test
    void allowsCreationUntilTheConfiguredLimit() {
        Parent parent = parentRepository.save(Parent.create("아이 제한 부모"));
        saveChildren(parent, 3);

        assertThatCode(() -> childCreationPolicy.validateCanCreate(parent.getId()))
                .doesNotThrowAnyException();
    }

    @Test
    void rejectsCreationWhenParentAlreadyHasFourChildren() {
        Parent parent = parentRepository.save(Parent.create("아이 제한 부모"));
        saveChildren(parent, 4);

        assertThatThrownBy(() -> childCreationPolicy.validateCanCreate(parent.getId()))
                .isInstanceOf(com.callmebaby.common.exception.BusinessException.class)
                .hasMessageContaining("아이 수 제한");
    }

    private void saveChildren(Parent parent, int count) {
        for (int index = 0; index < count; index++) {
            childRepository.save(Child.create(
                    parent,
                    "아이 " + index,
                    LocalDate.of(2020, 1, index + 1),
                    null,
                    null
            ));
        }
        childRepository.flush();
    }
}
