import { Link, useLocation } from "react-router-dom";
import { NAV_ITEMS, ROUTES } from "../../constants/routes";

export function Header() {
  const location = useLocation();

  return (
    <header className="site-header">
      <Link className="brand" to={ROUTES.home} aria-label="CallMeBaby 홈으로 이동">
        <span className="brand-mark" aria-hidden="true">C</span>
        <span className="brand-copy">CallMe<span>Baby</span></span>
      </Link>
      <nav className="header-nav" aria-label="주요 메뉴">
        {NAV_ITEMS.map((item) => {
          const isActive = location.pathname === item.to ||
            (item.key === "videoCall" && location.pathname.startsWith("/call"));

          return (
            <Link
              key={item.key}
              className="header-nav-link"
              to={item.to}
              aria-current={isActive ? "page" : undefined}
            >
              <span className="header-nav-icon" aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
