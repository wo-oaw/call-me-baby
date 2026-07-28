import { Outlet, useLocation } from "react-router-dom";
import { ROUTES } from "../../constants/routes";
import { Header } from "./Header";

export function PageLayout() {
  const location = useLocation();
  const isChildrenRoute = location.pathname === ROUTES.children;
  const isHomeRoute = location.pathname === ROUTES.home;

  return (
    <div
      className={`app-shell${isChildrenRoute ? " app-shell-children" : ""}${isHomeRoute ? " app-shell-home" : ""}`}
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
