import type { CallRoomSession, CallRole, GuestCallSession } from "../../api/callRooms";
import { LiveKitRoomProvider } from "./LiveKitRoomProvider";
import { ParentCallLayout } from "./ParentCallLayout";
import { ChildCallLayout } from "./ChildCallLayout";

type ParentRoomProps = {
  role: "PARENT";
  session: CallRoomSession;
  childName: string;
  childProfileImage: string | null;
  inviteUrl: string;
  copyLabel: string;
  onCopyInvite: () => void;
  onBeforeEnd?: () => Promise<void>;
  onEnd: () => void;
  onError?: (error: Error) => void;
};

type ChildRoomProps = {
  role: "CHILD";
  session: GuestCallSession;
  childName: string;
  parentName?: string;
  onEnd: () => void;
  onError?: (error: Error) => void;
};

export type CallRoomPageProps = ParentRoomProps | ChildRoomProps;

export function CallRoomPage(props: CallRoomPageProps) {
  const { role, session, onEnd, onError } = props;

  return (
    <LiveKitRoomProvider
      callRoomId={session.callRoomId}
      livekitToken={session.livekitToken}
      livekitUrl={session.livekitUrl}
      onError={onError}
      role={role satisfies CallRole}
    >
      {role === "PARENT" ? (
        <ParentCallLayout
          childName={props.childName}
          childProfileImage={props.childProfileImage}
          copyLabel={props.copyLabel}
          inviteUrl={props.inviteUrl}
          onBeforeEnd={props.onBeforeEnd}
          onCopyInvite={props.onCopyInvite}
          onEnd={onEnd}
        />
      ) : (
        <ChildCallLayout
          childName={props.childName}
          onEnd={onEnd}
          parentName={props.parentName}
        />
      )}
    </LiveKitRoomProvider>
  );
}
