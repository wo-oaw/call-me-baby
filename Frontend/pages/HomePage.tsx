import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import arrowNextIcon from "../src/assets/home/arrow-next.svg";
import familyHugImage from "../src/assets/home/home-family-hug.png";
import diaryImage from "../src/assets/home/picture-diary-characters.png";
import videoCallImage from "../src/assets/home/video-call.png";
import { ROUTES } from "../constants/routes";
import "../styles/home.css";

type HomeActionCardProps = {
  title: string;
  to: string;
  image: string;
  imageClassName: string;
  variant: "call" | "diary";
};

function HomeActionCard({
  title,
  to,
  image,
  imageClassName,
  variant,
}: HomeActionCardProps) {
  return (
    <Link
      className={`home-dashboard-card home-dashboard-card--${variant}`}
      to={to}
      aria-label={`${title} 페이지로 이동`}
    >
      <span className="home-dashboard-card-heading">
        <strong>{title}</strong>
        <span className="home-dashboard-arrow" aria-hidden="true">
          <img src={arrowNextIcon} alt="" />
        </span>
      </span>
      <span className="home-dashboard-card-image-frame" aria-hidden="true">
        <img
          className={`home-dashboard-card-image ${imageClassName}`}
          src={image}
          alt=""
        />
      </span>
    </Link>
  );
}

export function HomePage() {
  const { user } = useAuth();
  const displayName = user?.name || user?.nickname || "회원";

  return (
    <section className="home-dashboard" aria-labelledby="home-dashboard-title">
      <div className="home-dashboard-decorations" aria-hidden="true">
        <span className="home-dashboard-decoration home-dashboard-decoration-star" />
        <span className="home-dashboard-decoration home-dashboard-decoration-heart" />
        <span className="home-dashboard-decoration home-dashboard-decoration-wave" />
        <span className="home-dashboard-decoration home-dashboard-decoration-stroke home-dashboard-decoration-stroke-sky" />
        <span className="home-dashboard-decoration home-dashboard-decoration-stroke home-dashboard-decoration-stroke-pink" />
        <span className="home-dashboard-decoration home-dashboard-decoration-dots" />
        <span className="home-dashboard-decoration home-dashboard-decoration-pencil home-dashboard-decoration-pencil-yellow" />
        <span className="home-dashboard-decoration home-dashboard-decoration-pencil home-dashboard-decoration-pencil-orange" />
        <span className="home-dashboard-decoration home-dashboard-decoration-pencil home-dashboard-decoration-pencil-pink" />
        <span className="home-dashboard-decoration home-dashboard-decoration-pencil home-dashboard-decoration-pencil-sky" />
      </div>

      <div className="home-dashboard-intro">
        <h1 id="home-dashboard-title">
          <span>{displayName}님</span>
          <span>오늘은 아이와</span>
          <span>어떤 활동을 해볼까요?</span>
        </h1>
        <p>아이와 얼굴을 보며 다정한 하루를 만들어 보세요.</p>
        <img
          className="home-dashboard-family-image"
          src={familyHugImage}
          alt=""
          aria-hidden="true"
        />
      </div>

      <div className="home-dashboard-cards" aria-label="오늘의 활동">
        <HomeActionCard
          title="영상통화 하기"
          to={ROUTES.call}
          image={videoCallImage}
          imageClassName="home-dashboard-call-image"
          variant="call"
        />
        <HomeActionCard
          title="그림일기 보기"
          to={ROUTES.diary}
          image={diaryImage}
          imageClassName="home-dashboard-diary-image"
          variant="diary"
        />
      </div>
    </section>
  );
}
