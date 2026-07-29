import { NavigationItem } from "../common/NavigationItem";
import type { NavigationId, NavigationItemData } from "../../mock/mockData";

interface HeaderProps {
  logoSrc: string;
  navigationItems: readonly NavigationItemData[];
  activeNavigation: NavigationId | null;
  onNavigationChange: (id: NavigationId) => void;
}

export function Header({
  logoSrc,
  navigationItems,
  activeNavigation,
  onNavigationChange,
}: HeaderProps) {
  return (
    <header className="prototype-header" data-node-id="1030:9392">
      <div className="prototype-header__content">
        <a className="prototype-header__brand" href="#prototype-home" aria-label="CallMeBaby 홈">
          <img src={logoSrc} alt="CallMeBaby" />
        </a>
        <nav className="prototype-header__navigation" aria-label="주요 기능">
          {navigationItems.map((item) => (
            <NavigationItem
              key={item.id}
              item={item}
              isActive={activeNavigation === item.id}
              onSelect={onNavigationChange}
            />
          ))}
        </nav>
      </div>
    </header>
  );
}
