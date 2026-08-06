package com.callmebaby.conversation;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class SttTextQualityPolicyTest {
    private final SttTextQualityPolicy policy = new SttTextQualityPolicy();

    @ParameterizedTest
    @ValueSource(strings = {
            "아아아아아아아아",
            "하하하하하하",
            "ㅋㅋㅋㅋㅋㅋ",
            "어ㅓ어ㅓ어ㅓ",
            "아아아아아아ㅓ"
    })
    void rejectsRepeatedNoise(String text) {
        SttTextQualityPolicy.Assessment result = policy.assess(text);

        assertThat(result.accepted()).isFalse();
        assertThat(result.repetitionRatio()).isGreaterThanOrEqualTo(0.80);
        assertThat(result.reason()).isNotEqualTo("ACCEPTED");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "아아 공룡 그렸어",
            "진짜 진짜 재미있어",
            "공룡 공룡 공룡",
            "공룡 좋아",
            "아아"
    })
    void preservesMeaningfulOrShortSpeech(String text) {
        assertThat(policy.assess(text).accepted()).isTrue();
    }
}
