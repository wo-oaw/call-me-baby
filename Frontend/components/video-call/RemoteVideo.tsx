import {
  useRemoteParticipants,
  useTracks,
  VideoTrack,
} from "@livekit/components-react";
import { Track } from "livekit-client";

type RemoteVideoProps = {
  label: string;
  profileImage?: string | null;
};

export function RemoteVideo({ label, profileImage = null }: RemoteVideoProps) {
  const remoteParticipants = useRemoteParticipants();
  const participant = remoteParticipants[0];
  const tracks = useTracks([Track.Source.Camera], { onlySubscribed: false });
  const remoteCamera = tracks.find(
    (trackRef) =>
      !trackRef.participant.isLocal &&
      (!participant || trackRef.participant.identity === participant.identity),
  );

  if (!participant) {
    return (
      <div className="livekit-video-surface is-waiting" data-livekit-video-slot="remote">
        <div className="livekit-waiting-state">
          <span className="livekit-waiting-orbit" aria-hidden="true" />
          <strong>{label}의 입장을 기다리고 있어요</strong>
          <span>초대 링크를 열고 참여하면 영상이 나타납니다.</span>
        </div>
      </div>
    );
  }

  const cameraOn = participant.isCameraEnabled && Boolean(remoteCamera);

  return (
    <div className="livekit-video-surface" data-livekit-video-slot="remote">
      {cameraOn ? (
        <VideoTrack trackRef={remoteCamera} />
      ) : (
        <div className="livekit-video-fallback">
          {profileImage ? (
            <img src={profileImage} alt="" />
          ) : (
            <span aria-hidden="true">{label.slice(0, 1)}</span>
          )}
          <strong>카메라가 꺼져 있어요</strong>
        </div>
      )}
    </div>
  );
}
