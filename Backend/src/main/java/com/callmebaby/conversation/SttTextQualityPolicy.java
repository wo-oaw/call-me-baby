package com.callmebaby.conversation;

import java.text.Normalizer;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;

/** STT 환각성 반복 문자열을 토픽·관심사 입력에서 제외한다. */
@Component
public class SttTextQualityPolicy {
    private static final int MIN_REPEATED_LENGTH = 6;
    private static final double DOMINANT_NOISE_THRESHOLD = 0.80;
    private static final double SHORT_PATTERN_THRESHOLD = 0.85;
    private static final Set<Integer> REPETITION_NOISE_CHARACTERS = Set.of(
            (int) '어', (int) '아', (int) '으', (int) '음', (int) '응',
            (int) '엉', (int) '흠', (int) '하', (int) '호', (int) 'ㅋ',
            (int) 'ㅎ', (int) 'ㅠ', (int) 'ㅜ', (int) 'ㅓ', (int) 'ㅡ'
    );

    public Assessment assess(String text) {
        String compact = compact(text);
        int[] codePoints = compact.codePoints().toArray();
        if (codePoints.length < MIN_REPEATED_LENGTH) {
            return Assessment.accepted(text.length(), codePoints.length);
        }

        Map<Integer, Integer> frequencies = new HashMap<>();
        int dominantCount = 0;
        for (int codePoint : codePoints) {
            int count = frequencies.merge(codePoint, 1, Integer::sum);
            dominantCount = Math.max(dominantCount, count);
        }
        double dominantRatio = ratio(dominantCount, codePoints.length);
        if (frequencies.size() == 1) {
            return Assessment.rejected(
                    text.length(), codePoints.length, dominantRatio, "REPEATED_SINGLE_CHARACTER"
            );
        }

        boolean noiseOnly = frequencies.keySet().stream()
                .allMatch(REPETITION_NOISE_CHARACTERS::contains);
        if (noiseOnly && dominantRatio >= DOMINANT_NOISE_THRESHOLD) {
            return Assessment.rejected(
                    text.length(), codePoints.length, dominantRatio, "DOMINANT_NOISE_CHARACTERS"
            );
        }

        double shortPatternRatio = periodicMatchRatio(codePoints, 2);
        if (noiseOnly && codePoints.length >= 6 && shortPatternRatio >= SHORT_PATTERN_THRESHOLD) {
            return Assessment.rejected(
                    text.length(), codePoints.length, shortPatternRatio, "REPEATED_SHORT_NOISE_PATTERN"
            );
        }
        return Assessment.accepted(text.length(), codePoints.length);
    }

    private static String compact(String text) {
        String normalized = Normalizer.normalize(text, Normalizer.Form.NFC)
                .toLowerCase(Locale.ROOT);
        StringBuilder compact = new StringBuilder();
        normalized.codePoints()
                .filter(Character::isLetterOrDigit)
                .forEach(compact::appendCodePoint);
        return compact.toString();
    }

    private static double periodicMatchRatio(int[] codePoints, int unitLength) {
        int matches = 0;
        for (int index = 0; index < codePoints.length; index++) {
            if (codePoints[index] == codePoints[index % unitLength]) {
                matches++;
            }
        }
        return ratio(matches, codePoints.length);
    }

    private static double ratio(int count, int total) {
        return total == 0 ? 0.0 : (double) count / total;
    }

    public record Assessment(
            boolean accepted,
            int textLength,
            int compactLength,
            double repetitionRatio,
            String reason
    ) {
        private static Assessment accepted(int textLength, int compactLength) {
            return new Assessment(true, textLength, compactLength, 0.0, "ACCEPTED");
        }

        private static Assessment rejected(
                int textLength,
                int compactLength,
                double repetitionRatio,
                String reason
        ) {
            return new Assessment(false, textLength, compactLength, repetitionRatio, reason);
        }
    }
}
