import { useNavigate } from "react-router-dom";
import { ProfileSetupModal } from "../components/common/ProfileSetupModal";
import { ROUTES } from "../constants/routes";

export function CallPreparePage() {
  const navigate = useNavigate();

  return (
    <div className="profile-setup-route">
      <ProfileSetupModal
        open
        onClose={() => navigate(ROUTES.home)}
        onComplete={() => navigate(ROUTES.callChildren)}
      />
    </div>
  );
}
