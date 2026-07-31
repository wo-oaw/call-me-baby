"""Benchmark a local CTranslate2 Whisper model on AI-Hub validation audio."""

from __future__ import annotations

import argparse
import csv
import json
import re
import statistics
import time
from collections import defaultdict
from pathlib import Path

from faster_whisper import WhisperModel


LABEL_SOURCE_PAIRS = (
    ("[라벨]2.음성수집도구", "[원천]2.음성수집도구"),
    ("[라벨]3.스튜디오", "[원천]3.스튜디오"),
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--samples-per-stratum", type=int, default=2)
    parser.add_argument("--cpu-threads", type=int, default=0)
    return parser.parse_args()


def normalize(text: str, *, keep_space: bool) -> str:
    normalized = text.strip().lower()
    normalized = re.sub(r"[^0-9a-z가-힣\s]", "", normalized)
    normalized = re.sub(r"\s+", " ", normalized).strip()
    return normalized if keep_space else normalized.replace(" ", "")


def edit_distance(reference: str, prediction: str) -> int:
    previous = list(range(len(prediction) + 1))
    for index, reference_token in enumerate(reference, start=1):
        current = [index]
        for prediction_index, prediction_token in enumerate(prediction, start=1):
            current.append(
                min(
                    current[-1] + 1,
                    previous[prediction_index] + 1,
                    previous[prediction_index - 1]
                    + (reference_token != prediction_token),
                )
            )
        previous = current
    return previous[-1]


def percentile(values: list[float], percentile_value: float) -> float:
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    position = (len(ordered) - 1) * percentile_value
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    weight = position - lower
    return ordered[lower] * (1 - weight) + ordered[upper] * weight


def read_candidates(dataset_root: Path) -> list[dict[str, object]]:
    candidates: list[dict[str, object]] = []
    for label_name, source_name in LABEL_SOURCE_PAIRS:
        label_root = dataset_root / label_name
        source_root = dataset_root / source_name
        for label_path in label_root.rglob("*.json"):
            try:
                payload = json.loads(label_path.read_text(encoding="utf-8-sig"))
                utterance = payload["발화정보"]
                speaker = payload["녹음자정보"]
                conversation = payload["대화정보"]
                age = int(speaker["age"])
                gender = str(speaker["gender"])
                region = str(conversation["cityCode"])
                duration = float(utterance["recrdTime"])
                reference = str(utterance["stt"]).strip()
                filename = label_path.with_suffix(".wav").name
            except (KeyError, TypeError, ValueError, json.JSONDecodeError):
                continue

            relative_parent = label_path.parent.relative_to(label_root)
            audio_path = source_root / relative_parent / filename
            if (
                age not in {7, 8, 9, 10}
                or gender not in {"남", "여"}
                or region != "수도권"
                or not 1.5 <= duration <= 8.0
                or not reference
                or not audio_path.is_file()
            ):
                continue
            candidates.append(
                {
                    "audio_path": str(audio_path),
                    "reference": reference,
                    "age": age,
                    "gender": gender,
                    "region": region,
                    "speaker_id": str(speaker["recorderId"]),
                    "duration_seconds": duration,
                    "source": source_name,
                }
            )
    return candidates


def select_samples(
    candidates: list[dict[str, object]],
    samples_per_stratum: int,
) -> list[dict[str, object]]:
    strata: dict[tuple[int, str], list[dict[str, object]]] = defaultdict(list)
    for row in candidates:
        strata[(int(row["age"]), str(row["gender"]))].append(row)

    selected: list[dict[str, object]] = []
    for age in (7, 8, 9, 10):
        for gender in ("남", "여"):
            rows = sorted(
                strata[(age, gender)],
                key=lambda row: (
                    str(row["speaker_id"]),
                    str(row["audio_path"]),
                ),
            )
            chosen: list[dict[str, object]] = []
            used_speakers: set[str] = set()
            for row in rows:
                speaker_id = str(row["speaker_id"])
                if speaker_id in used_speakers:
                    continue
                chosen.append(row)
                used_speakers.add(speaker_id)
                if len(chosen) == samples_per_stratum:
                    break
            if len(chosen) < samples_per_stratum:
                for row in rows:
                    if row in chosen:
                        continue
                    chosen.append(row)
                    if len(chosen) == samples_per_stratum:
                        break
            if len(chosen) != samples_per_stratum:
                raise RuntimeError(
                    f"not enough samples for age={age}, gender={gender}: "
                    f"{len(chosen)}/{samples_per_stratum}"
                )
            selected.extend(chosen)
    return selected


def main() -> None:
    args = parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)

    selected = select_samples(
        read_candidates(args.dataset),
        args.samples_per_stratum,
    )
    load_started = time.perf_counter()
    model = WhisperModel(
        str(args.model),
        device="cpu",
        compute_type="int8",
        cpu_threads=args.cpu_threads,
    )
    model_load_seconds = time.perf_counter() - load_started

    rows: list[dict[str, object]] = []
    total_reference_characters = 0
    total_character_errors = 0
    for index, sample in enumerate(selected):
        started = time.perf_counter()
        segments, _ = model.transcribe(
            str(sample["audio_path"]),
            language="ko",
            task="transcribe",
            beam_size=1,
            condition_on_previous_text=False,
            vad_filter=False,
            without_timestamps=True,
        )
        prediction = " ".join(segment.text.strip() for segment in segments).strip()
        inference_seconds = time.perf_counter() - started
        reference_normalized = normalize(str(sample["reference"]), keep_space=False)
        prediction_normalized = normalize(prediction, keep_space=False)
        errors = edit_distance(reference_normalized, prediction_normalized)
        total_reference_characters += len(reference_normalized)
        total_character_errors += errors
        row = dict(sample)
        row.update(
            {
                "prediction": prediction,
                "inference_seconds": round(inference_seconds, 4),
                "rtf": round(
                    inference_seconds / float(sample["duration_seconds"]),
                    4,
                ),
                "cer_no_space": round(
                    errors / max(1, len(reference_normalized)),
                    6,
                ),
                "warmup": index == 0,
            }
        )
        rows.append(row)
        print(
            f"[{index + 1:02d}/{len(selected)}] "
            f"age={sample['age']} gender={sample['gender']} "
            f"latency={inference_seconds:.3f}s rtf={row['rtf']:.3f} "
            f"ref={sample['reference']} pred={prediction}"
        )

    measured = rows[1:] if len(rows) > 1 else rows
    latencies = [float(row["inference_seconds"]) for row in measured]
    total_audio_seconds = sum(float(row["duration_seconds"]) for row in measured)
    total_inference_seconds = sum(latencies)
    summary = {
        "model": str(args.model),
        "runtime": "faster-whisper/CTranslate2",
        "device": "cpu",
        "compute_type": "int8",
        "samples": len(rows),
        "measured_samples_excluding_warmup": len(measured),
        "model_load_seconds": round(model_load_seconds, 3),
        "audio_seconds_excluding_warmup": round(total_audio_seconds, 3),
        "latency_seconds": {
            "mean": round(statistics.mean(latencies), 4),
            "p50": round(percentile(latencies, 0.50), 4),
            "p95": round(percentile(latencies, 0.95), 4),
            "max": round(max(latencies), 4),
        },
        "end_to_end_rtf_excluding_warmup": round(
            total_inference_seconds / total_audio_seconds,
            4,
        ),
        "cer_no_space_all_samples": round(
            total_character_errors / max(1, total_reference_characters),
            6,
        ),
        "exact_match_all_samples": round(
            sum(
                normalize(str(row["reference"]), keep_space=True)
                == normalize(str(row["prediction"]), keep_space=True)
                for row in rows
            )
            / len(rows),
            6,
        ),
        "selection": "수도권 7~10세, 연령×성별 균형, 화자 우선 분산",
    }

    csv_path = args.output_dir / "local_cpu_int8_predictions.csv"
    with csv_path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    report_path = args.output_dir / "local_cpu_int8_report.json"
    report_path.write_text(
        json.dumps(summary, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    print(f"predictions: {csv_path}")
    print(f"report: {report_path}")


if __name__ == "__main__":
    main()
