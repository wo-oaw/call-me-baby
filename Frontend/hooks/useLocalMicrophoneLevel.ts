import { useLocalParticipant } from "@livekit/components-react";
import { useCallback, useEffect, useState } from "react";
import { Track } from "livekit-client";

const SAMPLE_INTERVAL_MS = 50;
const NOISE_FLOOR = 0.018;
const SPEECH_RANGE = 0.16;

function startLevelAnalyser(
  mediaStreamTrack: MediaStreamTrack,
  onLevel: (level: number) => void,
) {
  const AudioContextClass =
    window.AudioContext ??
    (window as typeof window & {
      webkitAudioContext?: typeof AudioContext;
    }).webkitAudioContext;

  if (!AudioContextClass) return () => undefined;

  const audioContext = new AudioContextClass();
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.72;

  const source = audioContext.createMediaStreamSource(
    new MediaStream([mediaStreamTrack]),
  );
  source.connect(analyser);
  void audioContext.resume().catch(() => undefined);

  const samples = new Uint8Array(analyser.fftSize);
  let animationFrame = 0;
  let lastSampleAt = 0;

  const sample = (now: number) => {
    if (now - lastSampleAt >= SAMPLE_INTERVAL_MS) {
      analyser.getByteTimeDomainData(samples);
      let sumOfSquares = 0;

      for (const sampleValue of samples) {
        const normalized = (sampleValue - 128) / 128;
        sumOfSquares += normalized * normalized;
      }

      const rms = Math.sqrt(sumOfSquares / samples.length);
      const normalizedLevel = Math.min(
        1,
        Math.max(0, (rms - NOISE_FLOOR) / SPEECH_RANGE),
      );
      onLevel(Math.round(normalizedLevel * 20) / 20);
      lastSampleAt = now;
    }

    animationFrame = window.requestAnimationFrame(sample);
  };

  animationFrame = window.requestAnimationFrame(sample);

  return () => {
    window.cancelAnimationFrame(animationFrame);
    source.disconnect();
    if (audioContext.state !== "closed") void audioContext.close();
  };
}

function useSteppedMicrophoneLevel() {
  const [level, setLevel] = useState(0);
  const updateLevel = useCallback((nextLevel: number) => {
    setLevel((currentLevel) =>
      currentLevel === nextLevel ? currentLevel : nextLevel,
    );
  }, []);

  return { level, setLevel, updateLevel };
}

export function useLocalMicrophoneLevel(enabled: boolean) {
  const { localParticipant } = useLocalParticipant();
  const { level, setLevel, updateLevel } = useSteppedMicrophoneLevel();

  useEffect(() => {
    if (!enabled) {
      setLevel(0);
      return;
    }

    let cancelled = false;
    let retryTimer = 0;
    let stopAnalyser: () => void = () => undefined;

    const connectAnalyser = () => {
      if (cancelled) return;

      const publication = localParticipant.getTrackPublication(
        Track.Source.Microphone,
      );
      const mediaStreamTrack = publication?.track?.mediaStreamTrack;

      if (!mediaStreamTrack || mediaStreamTrack.readyState !== "live") {
        retryTimer = window.setTimeout(connectAnalyser, 200);
        return;
      }

      stopAnalyser = startLevelAnalyser(mediaStreamTrack, updateLevel);
    };

    connectAnalyser();

    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
      stopAnalyser();
      setLevel(0);
    };
  }, [enabled, localParticipant, setLevel, updateLevel]);

  return level;
}

export function usePreviewMicrophoneLevel(enabled: boolean) {
  const { level, setLevel, updateLevel } = useSteppedMicrophoneLevel();

  useEffect(() => {
    if (!enabled || !navigator.mediaDevices?.getUserMedia) {
      setLevel(0);
      return;
    }

    let cancelled = false;
    let previewStream: MediaStream | null = null;
    let stopAnalyser: () => void = () => undefined;

    void navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        previewStream = stream;
        const track = stream.getAudioTracks()[0];
        if (cancelled || !track) {
          stream.getTracks().forEach((streamTrack) => streamTrack.stop());
          return;
        }
        stopAnalyser = startLevelAnalyser(track, updateLevel);
      })
      .catch(() => {
        if (!cancelled) setLevel(0);
      });

    return () => {
      cancelled = true;
      stopAnalyser();
      previewStream?.getTracks().forEach((track) => track.stop());
      setLevel(0);
    };
  }, [enabled, setLevel, updateLevel]);

  return level;
}
