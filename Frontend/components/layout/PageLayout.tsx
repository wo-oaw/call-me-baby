import { Outlet, useLocation } from "react-router-dom";
import { ROUTES } from "../../constants/routes";
import { Header } from "./Header";

export function PageLayout() {
  const location = useLocation();
  const isMemberRoute = location.pathname !== ROUTES.landing;
  const isChildrenRoute = location.pathname === ROUTES.children;
  const isHomeRoute = location.pathname === ROUTES.home;
  const isCallRoute = location.pathname.startsWith(ROUTES.call);
  const selectedCallChildId = (
    location.state as { childId?: number } | null
  )?.childId;
  const isSelectedCallRoute =
    location.pathname === ROUTES.call && selectedCallChildId !== undefined;

  return (
    <div
      className={`app-shell${isMemberRoute ? " app-shell-member" : ""}${isChildrenRoute ? " app-shell-children" : ""}${isHomeRoute ? " app-shell-home" : ""}${isCallRoute ? " app-shell-call" : ""}${isSelectedCallRoute ? " app-shell-call-selected" : ""}`}
    >
      <Header />
      <div className="app-body">
        <main className="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
