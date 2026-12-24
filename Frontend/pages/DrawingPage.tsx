import { useState } from "react";
import { Button } from "../components/common/Button";
import { PageHeading } from "../components/common/PageHeading";
import { Placeholder } from "../components/common/Placeholder";
import { DRAWING_COLORS } from "../constants/ui";
import { ROUTES } from "../constants/routes";

export function DrawingPage() {
  const [color, setColor] = useState(DRAWING_COLORS[0].value);
  const [saved, setSaved] = useState(false);

  return (
    <div className="page-stack drawing-page">
      <PageHeading
        eyebrow="SHARED DRAWING BOARD"
        title="함께 그려볼까요?"
        description="아이와 같은 화면을 보며 자유롭게 그림을 그려보세요."
        action={<Button variant="secondary" to={ROUTES.call}>통화로 돌아가기</Button>}
      />
      <div className="drawing-workspace">
        <aside className="drawing-toolbar">
          <div className="toolbar-group">
            <span className="toolbar-label">TOOLS</span>
            <div className="tool-buttons">
              <button className="is-active" type="button"><span>✎</span><small>펜</small></button>
              <button type="button"><span>⌫</span><small>지우개</small></button>
            </div>
          </div>
          <div className="toolbar-group">
            <span className="toolbar-label">COLORS</span>
            <div className="color-list">
              {DRAWING_COLORS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  title={item.name}
                  aria-label={item.name}
                  className={color === item.value ? "is-selected" : ""}
                  style={{ background: item.value }}
                  onClick={() => setColor(item.value)}
                />
              ))}
            </div>
          </div>
          <div className="toolbar-group">
            <span className="toolbar-label">STROKE</span>
            <div className="stroke-list">
              <button type="button">● 가늘게</button>
              <button type="button" className="is-active">● 보통</button>
              <button type="button">● 굵게</button>
            </div>
          </div>
          <div className="toolbar-divider" />
          <Button variant="ghost">전체 지우기</Button>
          <div className="drawing-session-actions">
            <Button variant="soft" onClick={() => setSaved(true)}>그림 저장</Button>
            <Button variant="primary" className="drawing-close-button" to={ROUTES.call}>그림판 닫기</Button>
            <Button variant="danger" to={ROUTES.diary}>통화 종료</Button>
          </div>
        </aside>
        <section className="canvas-area">
          <Placeholder
            className="canvas-placeholder"
            icon="✦"
            label="공동 그림판"
            description="LiveKit Data Packet 연결 후 이 영역에 실시간으로 그림이 공유됩니다."
          />
          <div className="canvas-status">
            <span className="selected-color" style={{ background: color }} />
            <span>현재 선택한 색상</span>
            <span>·</span>
            <span>{saved ? "그림이 저장되었어요." : "아이와 연결됨"}</span>
          </div>
        </section>
      </div>
      <div className="drawing-footer">
        <span>그림은 통화가 끝나면 그림일기에 함께 저장돼요.</span>
        <strong>{saved ? "저장 완료" : "자동 저장됨"}</strong>
      </div>
    </div>
  );
}
