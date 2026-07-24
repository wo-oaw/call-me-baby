import { NavLink } from "react-router-dom";
import { NAV_ITEMS, ROUTES } from "../../constants/routes";

export function Sidebar() {
  return (
    <aside className="sidebar" aria-label="부모 메뉴">
      <div className="sidebar-intro">
        <span className="sidebar-sun" aria-hidden="true">☼</span>
        <div>
          <strong>우리 가족 공간</strong>
          <span>따뜻한 순간을 모아보세요</span>
        </div>
      </div>
      <nav className="sidebar-nav" aria-label="주요 메뉴">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === ROUTES.home}
            className={({ isActive }) => `sidebar-link${isActive ? " is-active" : ""}`}
          >
            <span className="sidebar-icon" aria-hidden="true">{item.icon}</span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-note">
        <span aria-hidden="true">✎</span>
        <p>오늘도 아이와<br />새로운 이야기를 만들어보세요.</p>
      </div>
    </aside>
  );
}
