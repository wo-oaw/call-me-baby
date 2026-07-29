import { useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "../components/common/Button";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";
import { getStoredChildren } from "../data/childrenStorage";
import "../styles/call-selection.css";

export function VideoCallPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const childId = (location.state as { childId?: number } | null)?.childId;
  const children = getStoredChildren();
  const child = children.find((item) => item.id === childId);

  useEffect(() => {
    if (children.length === 0) navigate(ROUTES.children, { replace: true });
  }, [children.length, navigate]);

  if (!child) {
    if (children.length === 0) {
      return null;
    }

    return (
      <section className="call-children-page" aria-labelledby="call-children-title">
        <header className="call-children-heading">
          <h1 id="call-children-title">오늘은 누구와 이야기할까요?</h1>
        </header>

        <div className="call-children-list">
          {children.map((item) => (
            <Link
              className="call-child-card"
              key={item.id}
              to={ROUTES.call}
              state={{ childId: item.id }}
              aria-label={`${item.name}와 영상통화 준비`}
            >
              <img
                src={item.profileImage || FIGMA_ASSETS.registerAvatar}
                alt=""
              />
              <h2>{item.name}</h2>
            </Link>
          ))}
        </div>
      </section>
    );
  }

  return (
    <div className="call-page call-selected-child-page">
      <section className="call-selected-child" aria-labelledby="selected-child-title">
        <div className="call-selected-child-profile">
          <img
            src={child.profileImage || FIGMA_ASSETS.registerAvatar}
            alt=""
          />
          <h1 id="selected-child-title">{child.name}</h1>
        </div>
        <div className="call-selected-child-actions">
          <Button
            className="call-start-button"
            onClick={() => navigate(ROUTES.callWaiting, { state: { childId: child.id } })}
          >
            영상통화 시작
          </Button>
          <Button
            className="call-reselect-button"
            variant="secondary"
            onClick={() => navigate(ROUTES.call, { replace: true })}
          >
            아이 다시 선택
          </Button>
        </div>
      </section>
    </div>
  );
}
