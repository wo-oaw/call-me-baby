import { Link } from "react-router-dom";
import { ROUTES } from "../../constants/routes";

export function Header() {
  return (
    <header className="site-header">
      <Link className="brand" to={ROUTES.home} aria-label="CallMeBaby 홈으로 이동">
        <span className="brand-mark" aria-hidden="true">C</span>
        <span className="brand-copy">CallMe<span>Baby</span></span>
      </Link>
      <p className="header-message">함께 그린 오늘을 오래 간직해요</p>
      <Link className="profile-menu" to={ROUTES.mypage} aria-label="마이페이지로 이동">
        <span className="profile-avatar" aria-hidden="true">P</span>
        <span>보호자 계정</span>
        <span aria-hidden="true">⌄</span>
      </Link>
    </header>
  );
}
