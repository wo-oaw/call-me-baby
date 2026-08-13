import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { FIGMA_ASSETS } from "../../constants/figmaAssets";
import { ROUTES } from "../../constants/routes";
import logo from "../../assets/landing/logo.png";

type HeaderNavItem = {
  label: string;
  to: string;
  iconClassName: string;
  icon: string;
  active: boolean;
};

function HeaderNavItem({
  label,
  to,
  iconClassName,
  icon,
  active,
}: HeaderNavItem) {
  const iconWrapperClassName = active
    ? "figma-nav-icon-active"
    : "figma-nav-icon";

  return (
    <Link
      className={`figma-nav-item${active ? " is-active" : ""}`}
      to={to}
      aria-current={active ? "page" : undefined}
    >
      <span
        className={`${iconWrapperClassName} figma-nav-icon-wrapper ${iconClassName}`}
        aria-hidden="true"
      >
        <img className="figma-nav-icon-base" src={icon} alt="" />
        <img className="figma-nav-icon-on" src={icon} alt="" />
      </span>

      <span>{label}</span>
    </Link>
  );
}

export function Header() {
  const location = useLocation();
  const { status } = useAuth();

  const isAuthenticated = status === "authenticated";

  const logoDestination = isAuthenticated
    ? ROUTES.home
    : ROUTES.landing;

  const isActive = (route: string) =>
    location.pathname === route ||
    location.pathname.startsWith(`${route}/`);

  const isCallActive = location.pathname.startsWith("/call");

  const navItems: HeaderNavItem[] = [
    {
      label: "영상통화",
      to: ROUTES.call,
      iconClassName: "figma-nav-icon-video",
      icon: FIGMA_ASSETS.videoCall,
      active: isCallActive,
    },
    {
      label: "그림일기",
      to: ROUTES.diary,
      iconClassName: "figma-nav-icon-diary",
      icon: FIGMA_ASSETS.drawingDiary,
      active: isActive(ROUTES.diary),
    },
    {
      label: "아이관리",
      to: ROUTES.children,
      iconClassName: "figma-nav-icon-child",
      icon: FIGMA_ASSETS.children,
      active: isActive(ROUTES.children),
    },
    {
      label: isAuthenticated ? "마이" : "로그인",
      to: isAuthenticated ? ROUTES.mypage : ROUTES.login,
      iconClassName: isAuthenticated
        ? "figma-nav-icon-mypage"
        : "figma-nav-icon-login",
      icon: isAuthenticated
        ? FIGMA_ASSETS.myPage
        : FIGMA_ASSETS.login,
      active: isAuthenticated && isActive(ROUTES.mypage),
    },
  ];

  return (
    <header className="site-header site-header-figma">
      <Link
        className="figma-brand"
        to={logoDestination}
        aria-label={`콜미베이비 ${
          isAuthenticated ? "홈" : "랜딩페이지"
        }으로 이동`}
      >
        <img src={logo} alt="콜미베이비" />
      </Link>

      <nav
        className="figma-header-nav"
        aria-label="주요 메뉴"
      >
        {navItems.map((item) => (
          <HeaderNavItem
            key={item.to}
            {...item}
          />
        ))}
      </nav>
    </header>
  );
}