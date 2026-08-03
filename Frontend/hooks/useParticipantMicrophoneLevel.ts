import {
  useLocalParticipant,
  useRemoteParticipants,
  useTrackVolume,
} from "@livekit/components-react";
import { Track } from "livekit-client";

const VOLUME_FLOOR = 0.025;
const VOLUME_RANGE = 0.22;

export function useParticipantMicrophoneLevel(
  enabled: boolean,
  isLocal: boolean,
) {
  const { localParticipant } = useLocalParticipant();
  const remoteParticipants = useRemoteParticipants();
  const participant = isLocal ? localParticipant : remoteParticipants[0];
  const microphoneTrack = enabled
    ? participant
        ?.getTrackPublication(Track.Source.Microphone)
        ?.audioTrack
    : undefined;
  const rawVolume = useTrackVolume(microphoneTrack, {
    fftSize: 64,
    smoothingTimeConstant: 0.78,
  });

  if (!enabled) return 0;

  const normalizedVolume = Math.min(
    1,
    Math.max(0, (rawVolume - VOLUME_FLOOR) / VOLUME_RANGE),
  );

  return Math.pow(normalizedVolume, 0.72);
}
