# STT deployment profiles

All profiles expose the same API contract. The caller only changes the base URL.

## CPU EC2 or local CPU

Convert the merged Hugging Face model once on a development machine:

```powershell
ct2-transformers-converter `
  --model C:\models\whisper-small-child-ko-v2-merged `
  --output_dir C:\models\whisper-small-child-ko-v2-ct2-int8 `
  --quantization int8 `
  --copy_files tokenizer.json tokenizer_config.json preprocessor_config.json generation_config.json
```

Set `STT_MODEL_HOST_PATH` to the converted directory and generate a random API
key of at least 32 characters. Run from the repository root:

```powershell
docker compose -f AI/stt/compose.cpu.yml up --build
```

Use one worker. Increase replicas only after measuring available CPU and memory.

## GPU server or RunPod

Convert the merged model once without modifying the source directory. The host
does not need a Python environment; run the converter from the updated STT image.
For a V100, use FP16:

```bash
docker compose \
  -p callmebaby-stt-dev \
  --env-file /opt/callmebaby/stt/.env \
  -f AI/stt/compose.gpu.yml \
  run --rm --no-deps \
  --entrypoint bash \
  -v /opt/callmebaby/models/stt/whisper-small-child-ko-v2-merged:/source:ro \
  -v /opt/callmebaby/models/stt:/converted \
  stt-api \
  /app/AI/stt/scripts/convert_merged_model.sh \
  /source \
  /converted/whisper-small-child-ko-v2-ct2-fp16 \
  float16
```

Set `STT_MODEL_HOST_PATH` to the converted directory, install NVIDIA Container
Toolkit, and verify `nvidia-smi` inside the container.

```powershell
$env:STT_MODEL_HOST_PATH="C:\models\whisper-small-child-ko-v2-ct2-fp16"
$env:STT_MODEL_BACKEND="faster-whisper"
$env:STT_MODEL_DEVICE="cuda"
$env:STT_COMPUTE_TYPE="float16"
$env:CUDA_VISIBLE_DEVICES="0"
docker compose -f AI/stt/compose.gpu.yml up --build
```

On the shared SSAFY V100 server set `CUDA_VISIBLE_DEVICES=1`; PyTorch then sees
the assigned physical GPU as `cuda:0`. Confirm that the PyTorch wheel includes
`sm_70` before serving.

To roll back, point `STT_MODEL_HOST_PATH` at the original merged directory and
set `STT_MODEL_BACKEND=transformers`, `STT_MODEL_DEVICE=cuda:0`, and
`STT_COMPUTE_TYPE=float16`, then recreate only `stt-api`. The container mount
path stays `/models/stt-model` for both runtimes.

## Local GPU with a tunnel

Run the GPU profile bound to localhost. Prefer a named Cloudflare Tunnel with
an access policy. A quick tunnel is suitable only for a short integration test:

```powershell
cloudflared tunnel --url http://127.0.0.1:8001
```

Configure the deployed AI/Backend caller with the generated HTTPS base URL and
the same `X-Internal-Api-Key`. Keep docs disabled, do not log audio or transcript
payloads, rotate the key after a quick-tunnel test, and expect service loss when
the laptop sleeps or changes network.

## Verification

```powershell
curl.exe http://127.0.0.1:8001/health/ready
curl.exe -X POST http://127.0.0.1:8001/internal/ai/stt/transcriptions `
  -H "X-Internal-Api-Key: $env:STT_INTERNAL_API_KEY" `
  -F "audio=@sample.wav;type=audio/wav"
```

Do not expose port 8001 directly to the public Internet. For a persistent GPU
server use a private network, VPN, or authenticated reverse proxy between the
deployed service and the STT API.
