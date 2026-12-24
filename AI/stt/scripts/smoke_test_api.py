"""Start the STT API, send one real audio request, and save the result."""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import httpx


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo-root", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--audio", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--port", type=int, default=8001)
    parser.add_argument("--cpu-threads", type=int, default=8)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    api_key = "local-smoke-test-internal-key-123456"
    environment = os.environ.copy()
    environment.update(
        {
            "STT_MODEL_PATH": str(args.model.resolve()),
            "STT_MODEL_BACKEND": "faster-whisper",
            "STT_MODEL_DEVICE": "cpu",
            "STT_COMPUTE_TYPE": "int8",
            "STT_CPU_THREADS": str(args.cpu_threads),
            "STT_BEAM_SIZE": "1",
            "STT_LOCAL_FILES_ONLY": "true",
            "STT_INTERNAL_API_KEY": api_key,
            "STT_ENABLE_DOCS": "false",
        }
    )
    command = [
        sys.executable,
        "-m",
        "uvicorn",
        "AI.stt.api:create_default_app",
        "--factory",
        "--host",
        "127.0.0.1",
        "--port",
        str(args.port),
        "--workers",
        "1",
    ]
    creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    process = subprocess.Popen(
        command,
        cwd=args.repo_root,
        env=environment,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        creationflags=creation_flags,
    )
    base_url = f"http://127.0.0.1:{args.port}"
    try:
        ready_payload = None
        for _ in range(60):
            if process.poll() is not None:
                stdout, stderr = process.communicate()
                raise RuntimeError(
                    f"STT API exited early\nstdout={stdout}\nstderr={stderr}"
                )
            try:
                response = httpx.get(f"{base_url}/health/ready", timeout=1.0)
                if response.status_code == 200:
                    ready_payload = response.json()
                    break
            except httpx.HTTPError:
                pass
            time.sleep(0.25)
        if ready_payload is None:
            raise RuntimeError("STT API did not become ready within 15 seconds")

        started = time.perf_counter()
        with args.audio.open("rb") as audio_file:
            response = httpx.post(
                f"{base_url}/internal/ai/stt/transcriptions",
                headers={"X-Internal-Api-Key": api_key},
                files={"audio": (args.audio.name, audio_file, "audio/wav")},
                timeout=30.0,
            )
        wall_seconds = time.perf_counter() - started
        response.raise_for_status()
        result = {
            "health": ready_payload,
            "transcription": response.json(),
            "http_wall_seconds": round(wall_seconds, 4),
            "audio": str(args.audio),
        }
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(
            json.dumps(result, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        print(json.dumps(result, ensure_ascii=False, indent=2))
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)


if __name__ == "__main__":
    main()
