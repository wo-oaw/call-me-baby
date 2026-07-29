import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "../components/common/Button";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";
import { getStoredChildren } from "../data/childrenStorage";

export function VideoCallPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const childId = (location.state as { childId?: number } | null)?.childId;
  const children = getStoredChildren();
  const child = children.find((item) => item.id === childId) ?? children[0];

  useEffect(() => {
    if (children.length === 0) navigate(ROUTES.children, { replace: true });
  }, [children.length, navigate]);

  if (!child) {
    return null;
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
            onClick={() => navigate(ROUTES.children)}
          >
            아이 다시 선택
          </Button>
        </div>
      </section>
    </div>
  );
}
