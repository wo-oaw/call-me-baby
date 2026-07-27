import { Link } from "react-router-dom";
import { NAV_ITEMS, ROUTES } from "../../constants/routes";

export function Header() {
  return (
    <header className="site-header">
      <Link className="brand" to={ROUTES.home} aria-label="CallMeBaby 홈으로 이동">
        <span className="brand-mark" aria-hidden="true">C</span>
        <span className="brand-copy">CallMe<span>Baby</span></span>
      </Link>
      <p className="header-message">안녕하세요</p>
      <nav className="header-nav" aria-label="주요 메뉴">
        {NAV_ITEMS.map((item) => (
          <Link key={item.label} className="header-nav-link" to={item.to}>
            {item.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
