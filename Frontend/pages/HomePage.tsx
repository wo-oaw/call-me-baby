import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ROUTES } from "../constants/routes";

export function HomePage() {
  const { user, status } = useAuth();

  const userName = user?.name || user?.nickname;
  const greetingName = userName ? `${userName}님` : "보호자님";

  return (
    <div className="member-home">
      <section
        className="member-home-intro"
        aria-labelledby="member-home-title"
      >
        <h1 id="member-home-title">
          <span
            className={`member-user-name ${
              status === "loading" ? "is-loading" : ""
            }`}
            aria-busy={status === "loading"}
          >
            {greetingName}
          </span>
          <br />
          오늘은 아이와
          <br />
          어떤 활동을 해볼까요?
        </h1>

        <p>아이와 얼굴을 보며 다정한 하루를 만들어 보세요.</p>
      </section>

      <section
        className="member-home-actions"
        aria-label="서비스 바로가기"
      >
        <Link
          className="member-action-card member-call-card"
          to={ROUTES.callPrepare}
        >
          <div className="member-card-heading">
            <h2>영상통화 하기</h2>
            <span aria-hidden="true">→</span>
          </div>

          <div
            className="member-card-art member-call-art"
            aria-hidden="true"
          >
            <span className="member-art-tablet">▣</span>
            <span className="member-art-child">🐶</span>
            <span className="member-art-heart">♥</span>
          </div>
        </Link>

        <Link
          className="member-action-card member-diary-card"
          to={ROUTES.diary}
        >
          <div className="member-card-heading">
            <h2>그림일기 보기</h2>
            <span aria-hidden="true">→</span>
          </div>

          <div
            className="member-card-art member-diary-art"
            aria-hidden="true"
          >
            <span className="member-art-rabbit">🐰</span>
            <span className="member-art-book">▤</span>
          </div>
        </Link>
      </section>
    </div>
  );
}