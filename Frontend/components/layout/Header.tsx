import { Link, useLocation } from "react-router-dom";
import { GUEST_NAV_ITEMS, MEMBER_NAV_ITEMS, ROUTES } from "../../constants/routes";

export function Header() {
  const { pathname } = useLocation();
  const isLandingPage = pathname === ROUTES.landing;
  const logoDestination = isLandingPage ? ROUTES.landing : ROUTES.home;
  const navigationItems = isLandingPage ? GUEST_NAV_ITEMS : MEMBER_NAV_ITEMS;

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
        {navigationItems.map((item) => (
          <Link
            key={item.label}
            className={`header-nav-link ${pathname.startsWith(item.to) ? "is-active" : ""}`}
            to={item.to}
          >
            <span className="header-nav-icon" aria-hidden="true">{item.icon}</span>
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>
    </header>
  );
}
