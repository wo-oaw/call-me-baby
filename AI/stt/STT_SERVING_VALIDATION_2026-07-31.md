# Whisper v2 serving validation

## Scope

- Release: `whisper-small-child-ko-v2-merged`
- CPU runtime: faster-whisper 1.2.1 / CTranslate2 4.8.1
- CPU quantization: INT8 post-training weight conversion
- GPU runtime: Transformers FP16 using the original merged directory
- API: one model per process, one worker, serialized inference

## Local CPU environment

| Item | Value |
|---|---|
| CPU | Intel Core i7-13700H |
| Logical processors | 20 |
| Memory | 31.6 GB |
| Benchmark threads | 8 |
| OS | Windows 11 |
| Source model size | about 465 MB |
| CTranslate2 INT8 size | about 238 MB |

The downloaded release passed every SHA-256 entry in its bundled checksum
file. Conversion creates a new directory and does not modify the merged model.

## Benchmark

The smoke set contains 16 Seoul-capital-region validation utterances. It is
balanced across ages 7, 8, 9, and 10 and gender, with speakers distributed
before selecting additional utterances. The first request is excluded from
latency and RTF aggregation as warm-up.

| Metric | Result |
|---|---:|
| Model load | 0.422 s |
| Samples | 16 (15 measured after warm-up) |
| Audio measured | 68.97 s |
| Mean latency | 1.628 s |
| p50 latency | 1.576 s |
| p95 latency | 1.860 s |
| Maximum latency | 2.138 s |
| End-to-end RTF | 0.354 |
| CER without spaces | 6.34% |
| Exact match | 50.0% |

RTF 0.354 means this laptop processed audio about 2.8 times faster than its
duration. This is fast enough for a single-user PoC after VAD closes an
utterance, but adds roughly 1.5 to 1.9 seconds of STT latency. A smaller EC2
instance can be slower, and concurrent calls will queue behind the inference
lock unless the service is replicated.

## Quantization smoke comparison

The same 16 sample IDs were matched against the previous GPU FP16 full
prediction CSV.

| Metric | CPU INT8 | GPU FP16 |
|---|---:|---:|
| CER without spaces | 6.34% | 7.04% |
| Identical normalized output | 15/16 | 15/16 |

No quality regression was observed in this small smoke set. This does not
replace the 44.5-hour release evaluation. Before a CPU production decision,
run the INT8 backend on a larger fixed sample and test the actual EC2 instance.

## API validation

- `GET /health/ready`: PASS, reports `cpu:int8`
- Real multipart WAV upload: PASS
- 5.4-second sample: model inference 1.400 s, HTTP wall time 1.435 s
- Unit/API contract tests: 12 passed
- Audio and transcript bodies are not logged

## Deployment decision

1. **Current PoC default:** CPU INT8 can be used for one active call at a time
   if an additional 1.5 to 2 seconds after utterance end is acceptable.
2. **Demo with lower latency or concurrent calls:** use the original merged
   model on a GPU server or local RTX GPU through an authenticated tunnel.
3. **Production:** prefer a persistent GPU endpoint or benchmarked CPU replicas.
   A Wi-Fi laptop tunnel is a temporary integration path, not an availability
   target.
4. The caller keeps one contract and changes only the STT base URL and internal
   API key between CPU, GPU, and tunnel deployments.

## Artifacts

- `AI/stt/DEPLOYMENT.md`
- `AI/stt/compose.cpu.yml`
- `AI/stt/compose.gpu.yml`
- `AI/stt/scripts/benchmark_local_model.py`
- `AI/stt/scripts/compare_cpu_gpu_predictions.py`
- `AI/stt/scripts/smoke_test_api.py`

Jira: `S15P11B101-294`
