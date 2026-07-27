import { Link, useLocation } from "react-router-dom";
import { NAV_ITEMS, ROUTES } from "../../constants/routes";

export function Header() {
  const { pathname } = useLocation();
  const isLandingPage = pathname === ROUTES.landing;
  const logoDestination = isLandingPage ? ROUTES.landing : ROUTES.home;

  return (
    <header className="site-header">
      <Link
        className="brand"
        to={logoDestination}
        aria-label={`CallMeBaby ${isLandingPage ? "랜딩페이지" : "홈"}으로 이동`}
      >
        <img
          className="brand-logo"
          src="/images/callmebaby-logo.png"
          alt=""
          aria-hidden="true"
        />
      </Link>
      <p className="header-message"></p>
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
