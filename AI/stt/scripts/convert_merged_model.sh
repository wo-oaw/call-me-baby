#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 || $# -gt 3 ]]; then
  echo "Usage: $0 SOURCE_MERGED_MODEL OUTPUT_CT2_MODEL [QUANTIZATION]" >&2
  exit 2
fi

source_model=$1
output_model=$2
quantization=${3:-float16}

if [[ ! -d "$source_model" ]]; then
  echo "Source model directory does not exist: $source_model" >&2
  exit 1
fi

if [[ -e "$output_model" ]]; then
  echo "Output path already exists; choose a new path: $output_model" >&2
  exit 1
fi

case "$quantization" in
  float16|int8|int8_float16) ;;
  *)
    echo "Unsupported quantization: $quantization" >&2
    exit 2
    ;;
esac

if [[ ! -f "$source_model/tokenizer.json" ]]; then
  echo "Source model is missing tokenizer.json: $source_model" >&2
  exit 1
fi

copy_files=(tokenizer.json)
for optional_file in \
  tokenizer_config.json \
  preprocessor_config.json \
  processor_config.json \
  generation_config.json; do
  if [[ -f "$source_model/$optional_file" ]]; then
    copy_files+=("$optional_file")
  fi
done

ct2-transformers-converter \
  --model "$source_model" \
  --output_dir "$output_model" \
  --quantization "$quantization" \
  --copy_files "${copy_files[@]}"

for required_file in model.bin config.json tokenizer.json; do
  if [[ ! -f "$output_model/$required_file" ]]; then
    echo "Converted model is incomplete: missing $required_file" >&2
    exit 1
  fi
done

if [[ -f "$source_model/merged_manifest.json" ]]; then
  cp "$source_model/merged_manifest.json" "$output_model/merged_manifest.json"
fi

echo "CTranslate2 model ready: $output_model"
