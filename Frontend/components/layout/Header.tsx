import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { FIGMA_ASSETS } from "../../constants/figmaAssets";
import { ROUTES } from "../../constants/routes";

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

  const isCallActive =
    location.pathname.startsWith("/call");

  return (
    <header className="site-header site-header-figma">
      <Link
        className="figma-brand"
        to={logoDestination}
        aria-label={`콜미베이비 ${
          isAuthenticated ? "홈" : "랜딩페이지"
        }으로 이동`}
      >
        <img
          src={FIGMA_ASSETS.logo}
          alt="콜미베이비"
        />
      </Link>

      <nav
        className="figma-header-nav"
        aria-label="주요 메뉴"
      >
          <Link
            className={`figma-nav-item ${
              isCallActive ? "is-active" : ""
            }`}
            to={ROUTES.callChildren}
          >
            <span
              className={`${
                isCallActive
                  ? "figma-nav-icon-active"
                  : "figma-nav-icon"
              } figma-nav-icon-video`}
            >
              <img
                className="figma-nav-icon-base"
                src={FIGMA_ASSETS.videoCall}
                alt=""
              />

              <img
                className="figma-nav-icon-on"
                src={FIGMA_ASSETS.hover.videoCall}
                alt=""
              />
            </span>

            <span>영상통화</span>
          </Link>

          <Link
            className={`figma-nav-item ${
              isActive(ROUTES.diary)
                ? "is-active"
                : ""
            }`}
            to={ROUTES.diary}
          >
            <span
              className={`${
                isActive(ROUTES.diary)
                  ? "figma-nav-icon-active"
                  : "figma-nav-icon"
              } figma-nav-icon-diary`}
            >
              <img
                className="figma-nav-icon-base"
                src={FIGMA_ASSETS.drawingDiary}
                alt=""
              />

              <img
                className="figma-nav-icon-on"
                src={FIGMA_ASSETS.hover.drawingDiary}
                alt=""
              />
            </span>

            <span>그림일기</span>
          </Link>

          <Link
            className={`figma-nav-item ${
              isActive(ROUTES.children)
                ? "is-active"
                : ""
            }`}
            to={ROUTES.children}
          >
            <span
              className={`${
                isActive(ROUTES.children)
                  ? "figma-nav-icon-active"
                  : "figma-nav-icon"
              } figma-nav-icon-child`}
            >
              <img
                className="figma-nav-icon-base"
                src={FIGMA_ASSETS.children}
                alt=""
              />

              <img
                className="figma-nav-icon-on"
                src={FIGMA_ASSETS.hover.children}
                alt=""
              />
            </span>

            <span>아이관리</span>
          </Link>

        {isAuthenticated ? (
          <Link
            className={`figma-nav-item ${
              isActive(ROUTES.mypage)
                ? "is-active"
                : ""
            }`}
            to={ROUTES.mypage}
          >
            <span
              className={`${
                isActive(ROUTES.mypage)
                  ? "figma-nav-icon-active"
                  : "figma-nav-icon"
              } figma-nav-icon-mypage`}
            >
              <img
                className="figma-nav-icon-base"
                src={FIGMA_ASSETS.myPage}
                alt=""
              />

              <img
                className="figma-nav-icon-on"
                src={FIGMA_ASSETS.hover.myPage}
                alt=""
              />
            </span>

            <span>마이</span>
          </Link>
        ) : (
          <Link className="figma-nav-item" to={ROUTES.login}>
            <span
              className="figma-nav-icon figma-nav-icon-login"
              aria-hidden="true"
            />
            <span>로그인</span>
          </Link>
        )}
      </nav>
    </header>
  );
}
