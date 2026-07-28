import { CallEmptyPage } from "./CallEmptyPage";
import { useNavigate } from "react-router-dom";
import { ProfileSetupModal } from "../components/common/ProfileSetupModal";
import { ROUTES } from "../constants/routes";
import { getStoredChildren } from "../data/childrenStorage";

export function CallPreparePage() {
  const navigate = useNavigate();

  if (getStoredChildren().length === 0) {
    return <CallEmptyPage />;
  }

  return (
    <div className="profile-setup-route">
      <ProfileSetupModal
        open
        onClose={() => navigate(ROUTES.home)}
        onComplete={() => navigate(ROUTES.callEmpty)}
      />
    </div>
  );
}
