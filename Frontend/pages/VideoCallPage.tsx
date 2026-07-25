import { Button } from "../components/common/Button";
import { Placeholder } from "../components/common/Placeholder";
import { ROUTES } from "../constants/routes";

export function VideoCallPage() { return <div className="call-page"><div className="call-topbar"><div><span className="live-dot" /><strong>서윤</strong>와 통화 중<span className="call-time">12:48</span></div><span>연결 상태 양호</span></div><div className="video-stage"><Placeholder className="remote-video" icon="☼" label="아이 화면" description="LiveKit 영상 연결 후 아이의 화면이 표시됩니다." /><div className="self-video"><Placeholder label="내 화면" icon="◉" /></div><div className="coach-panel"><span className="coach-icon">✦</span><div><p className="section-label">AI QUESTION</p><h2>오늘 가장 재미있었던 일은 뭐였나요?</h2><p>아이의 이야기를 기다려주세요.</p></div></div></div><div className="call-controls"><Button variant="secondary">🎙 음소거</Button><Button variant="secondary" to={ROUTES.drawing}>✎ 그림판 열기</Button><Button variant="danger" to={ROUTES.diary}>통화 종료</Button></div></div>; }
