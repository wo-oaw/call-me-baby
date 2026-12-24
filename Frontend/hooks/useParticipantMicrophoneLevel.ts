import {
  useLocalParticipant,
  useRemoteParticipants,
  useTrackVolume,
} from "@livekit/components-react";
import { useEffect, useState } from "react";
import { ParticipantEvent, Track } from "livekit-client";

const SIGNAL_FLOOR = 0.06;
const SIGNAL_RANGE = 0.3;

export function useParticipantMicrophoneLevel(
  enabled: boolean,
  isLocal: boolean,
) {
  const { localParticipant } = useLocalParticipant();
  const remoteParticipants = useRemoteParticipants();
  const participant = isLocal ? localParticipant : remoteParticipants[0];
  const [isSpeaking, setIsSpeaking] = useState(
    participant?.isSpeaking ?? false,
  );
  const microphoneTrack = enabled
    ? participant
        ?.getTrackPublication(Track.Source.Microphone)
        ?.audioTrack
    : undefined;
  const rawVolume = useTrackVolume(microphoneTrack, {
    fftSize: 64,
    smoothingTimeConstant: 0.82,
  });
  const [displayLevel, setDisplayLevel] = useState(0);

  useEffect(() => {
    if (!participant) {
      setIsSpeaking(false);
      return;
    }

    setIsSpeaking(participant.isSpeaking);
    const handleSpeakingChange = (speaking: boolean) => {
      setIsSpeaking(speaking);
    };
    participant.on(ParticipantEvent.IsSpeakingChanged, handleSpeakingChange);

    return () => {
      participant.off(ParticipantEvent.IsSpeakingChanged, handleSpeakingChange);
    };
  }, [participant]);

  useEffect(() => {
    if (!enabled || !isSpeaking || rawVolume <= SIGNAL_FLOOR) {
      setDisplayLevel(0);
      return;
    }

    const normalizedVolume = Math.min(
      1,
      Math.max(0, (rawVolume - SIGNAL_FLOOR) / SIGNAL_RANGE),
    );
    const targetLevel = Math.pow(normalizedVolume, 0.72);

    setDisplayLevel((currentLevel) => {
      const response = targetLevel > currentLevel ? 0.74 : 0.34;
      const nextLevel = currentLevel + (targetLevel - currentLevel) * response;
      return Math.round(nextLevel * 100) / 100;
    });
  }, [enabled, isSpeaking, rawVolume]);

  return displayLevel;
}
