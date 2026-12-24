import unittest

from livekit import rtc

from AI.stt.config import SttAgentSettings
from AI.stt.vad import WebRtcVadSegmenter


class SequenceDetector:
    def __init__(self, results: list[bool]) -> None:
        self._results = iter(results)

    def is_speech(self, pcm: bytes, sample_rate: int) -> bool:
        del pcm, sample_rate
        return next(self._results)


def settings(**overrides: int) -> SttAgentSettings:
    values = {
        "livekit_url": "ws://localhost:7880",
        "livekit_api_key": "devkey",
        "livekit_api_secret": "secret",
        "call_room_id": 15,
        "child_id": 7,
        "vad_speech_start_ms": 40,
        "vad_silence_end_ms": 60,
        "vad_min_speech_ms": 60,
        "vad_pre_roll_ms": 40,
        "vad_max_utterance_ms": 1_000,
    }
    values.update(overrides)
    return SttAgentSettings(**values)


def frame(value: int = 0) -> rtc.AudioFrame:
    sample_count = 16_000 * 20 // 1_000
    pcm = int(value).to_bytes(2, byteorder="little", signed=True) * sample_count
    return rtc.AudioFrame(pcm, 16_000, 1, sample_count)


class WebRtcVadSegmenterTest(unittest.TestCase):
    def test_emits_utterance_after_silence(self) -> None:
        detector = SequenceDetector([False, True, True, True, False, False, False])
        segmenter = WebRtcVadSegmenter(settings(), detector)

        results = [segmenter.accept(frame(index)) for index in range(7)]
        utterance = results[-1]

        self.assertIsNotNone(utterance)
        assert utterance is not None
        self.assertEqual(120, utterance.duration_ms)
        self.assertEqual(60, utterance.speech_ms)
        self.assertEqual(16_000 * 2 * utterance.duration_ms // 1_000, len(utterance.pcm))

    def test_discards_short_noise(self) -> None:
        detector = SequenceDetector([True, True, False, False, False])
        segmenter = WebRtcVadSegmenter(settings(vad_min_speech_ms=60), detector)

        result = None
        for index in range(5):
            result = segmenter.accept(frame(index))

        self.assertIsNone(result)

    def test_350ms_minimum_is_satisfied_on_the_next_20ms_frame(self) -> None:
        below = WebRtcVadSegmenter(
            settings(vad_min_speech_ms=350),
            SequenceDetector([True] * 17 + [False] * 3),
        )
        below_result = None
        for index in range(20):
            below_result = below.accept(frame(index))
        self.assertIsNone(below_result)

        accepted = WebRtcVadSegmenter(
            settings(vad_min_speech_ms=350),
            SequenceDetector([True] * 18 + [False] * 3),
        )
        accepted_result = None
        for index in range(21):
            accepted_result = accepted.accept(frame(index))
        self.assertIsNotNone(accepted_result)
        assert accepted_result is not None
        self.assertEqual(360, accepted_result.speech_ms)

    def test_flushes_active_utterance_when_track_ends(self) -> None:
        detector = SequenceDetector([True, True, True])
        segmenter = WebRtcVadSegmenter(settings(), detector)
        for index in range(3):
            self.assertIsNone(segmenter.accept(frame(index)))

        utterance = segmenter.flush()

        self.assertIsNotNone(utterance)
        assert utterance is not None
        self.assertEqual(60, utterance.speech_ms)

    def test_rejects_unexpected_audio_format(self) -> None:
        segmenter = WebRtcVadSegmenter(settings(), SequenceDetector([]))
        wrong_frame = rtc.AudioFrame(bytes(160 * 2), 8_000, 1, 160)

        with self.assertRaisesRegex(ValueError, "sample rate"):
            segmenter.accept(wrong_frame)


if __name__ == "__main__":
    unittest.main()
