import { Button } from "../components/common/Button";
import { ROUTES } from "../constants/routes";

export function HomePage() {
  const [profileSetupOpen, setProfileSetupOpen] = useState(false);

  return (
    <div className="home-page" aria-label="주요 기능">
      <Button className="home-action-button" size="large" to={ROUTES.callPrepare}>
        영상통화
      </Button>
      <Button className="home-action-button" size="large" variant="soft" to={ROUTES.diary}>
        그림일기
      </Button>
    </div>
      <ProfileSetupModal
        open={profileSetupOpen}
        onClose={() => setProfileSetupOpen(false)}
        onComplete={() => setProfileSetupOpen(false)}
      />
    </>
  );
}
