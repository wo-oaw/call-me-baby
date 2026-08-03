import {
  useLocalParticipant,
  useTracks,
  VideoTrack,
} from "@livekit/components-react";
import { Track } from "livekit-client";
import { CameraOffPlaceholder } from "./ParentMediaStatus";

type LocalVideoProps = {
  label?: string;
  profileImage?: string | null;
};

function ParticipantFallback({
  label,
  profileImage,
  cameraOff,
}: LocalVideoProps & { cameraOff: boolean }) {
  return (
    <div className="livekit-video-fallback">
      {profileImage ? (
        <img src={profileImage} alt="" />
      ) : (
        <span aria-hidden="true">{label?.slice(0, 1) ?? "나"}</span>
      )}
      <strong>{cameraOff ? "카메라가 꺼져 있어요" : label ?? "나"}</strong>
    </div>
  );
}

export function LocalVideo({ label = "나", profileImage = null }: LocalVideoProps) {
  const { localParticipant } = useLocalParticipant();
  const tracks = useTracks([Track.Source.Camera], { onlySubscribed: false });
  const localCamera = tracks.find((trackRef) => trackRef.participant.isLocal);

  return (
    <div className="livekit-video-surface" data-livekit-video-slot="local">
      {localParticipant.isCameraEnabled && localCamera ? (
        <VideoTrack className="camera-video--mirrored" trackRef={localCamera} />
      ) : !localParticipant.isCameraEnabled ? (
        <CameraOffPlaceholder label={label} profileImage={profileImage} />
      ) : (
        <ParticipantFallback
          cameraOff={false}
          label={label}
          profileImage={profileImage}
        />
      )}
    </div>
  );
}
