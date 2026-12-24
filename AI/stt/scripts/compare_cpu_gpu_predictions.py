"""Compare local CPU INT8 output with an existing GPU FP16 prediction CSV."""

from __future__ import annotations

import argparse
import csv
import json
import re
from pathlib import Path, PurePosixPath


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--cpu", type=Path, required=True)
    parser.add_argument("--gpu", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    return parser.parse_args()


def normalize(text: str) -> str:
    normalized = text.strip().lower()
    normalized = re.sub(r"[^0-9a-z가-힣\s]", "", normalized)
    return re.sub(r"\s+", "", normalized)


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


def main() -> None:
    args = parse_args()
    with args.gpu.open(encoding="utf-8-sig", newline="") as file:
        gpu_rows = {
            str(row.get("id") or PurePosixPath(row["audio_path"]).stem): row
            for row in csv.DictReader(file)
        }
    with args.cpu.open(encoding="utf-8-sig", newline="") as file:
        cpu_rows = list(csv.DictReader(file))

    comparisons = []
    reference_characters = 0
    cpu_errors = 0
    gpu_errors = 0
    for cpu_row in cpu_rows:
        sample_id = Path(cpu_row["audio_path"]).stem
        gpu_row = gpu_rows.get(sample_id)
        if gpu_row is None:
            continue
        reference = normalize(cpu_row["reference"])
        cpu_prediction = normalize(cpu_row["prediction"])
        gpu_prediction = normalize(gpu_row["prediction"])
        reference_characters += len(reference)
        cpu_errors += edit_distance(reference, cpu_prediction)
        gpu_errors += edit_distance(reference, gpu_prediction)
        comparisons.append(
            {
                "id": sample_id,
                "reference": cpu_row["reference"],
                "cpu_prediction": cpu_row["prediction"],
                "gpu_prediction": gpu_row["prediction"],
                "same_normalized_prediction": cpu_prediction == gpu_prediction,
            }
        )

    if len(comparisons) != len(cpu_rows):
        raise RuntimeError(
            f"only matched {len(comparisons)}/{len(cpu_rows)} CPU samples"
        )
    cpu_cer = cpu_errors / max(1, reference_characters)
    gpu_cer = gpu_errors / max(1, reference_characters)
    result = {
        "matched_samples": len(comparisons),
        "cpu_int8_cer_no_space": round(cpu_cer, 6),
        "gpu_fp16_cer_no_space": round(gpu_cer, 6),
        "cpu_minus_gpu_cer_percentage_points": round((cpu_cer - gpu_cer) * 100, 3),
        "identical_normalized_predictions": sum(
            row["same_normalized_prediction"] for row in comparisons
        ),
        "comparisons": comparisons,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(result, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
