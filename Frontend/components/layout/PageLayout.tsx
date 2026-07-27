import { Outlet, useLocation } from "react-router-dom";
import { ROUTES } from "../../constants/routes";
import { Header } from "./Header";

export function PageLayout() {
  const location = useLocation();
  const isChildrenRoute = location.pathname === ROUTES.children;

  return (
    <div className={`app-shell ${isChildrenRoute ? "app-shell-children" : ""}`}>
      <Header />
      <div className="app-body">
        <main className="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
