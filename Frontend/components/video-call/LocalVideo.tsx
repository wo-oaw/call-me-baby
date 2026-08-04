import {
  useLocalParticipant,
  useTracks,
} from "@livekit/components-react";
import { Track } from "livekit-client";
import { CameraVideoSurface } from "./CameraVideoSurface";
import type { CameraTransition } from "./useCameraToggle";

type LocalVideoProps = {
  cameraTransition?: CameraTransition;
  label?: string;
  profileImage?: string | null;
};

export function LocalVideo({
  cameraTransition = null,
  label = "나",
  profileImage = null,
}: LocalVideoProps) {
  const { localParticipant } = useLocalParticipant();
  const tracks = useTracks([Track.Source.Camera], { onlySubscribed: false });
  const localCamera = tracks.find((trackRef) => trackRef.participant.isLocal);
  const cameraEnabled = Boolean(
    localCamera?.publication.track &&
      !localCamera.publication.isMuted &&
      localParticipant.isCameraEnabled,
  );

  return (
    <CameraVideoSurface
      cameraEnabled={cameraEnabled}
      label={label}
      participantType="local"
      profileImage={profileImage}
      trackRef={localCamera}
      transition={cameraTransition}
    />
  );
}
