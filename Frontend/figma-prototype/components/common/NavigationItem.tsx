import type { NavigationItemData } from "../../mock/mockData";

interface NavigationItemProps {
  item: NavigationItemData;
  isActive: boolean;
  onSelect: (id: NavigationItemData["id"]) => void;
}

export function NavigationItem({ item, isActive, onSelect }: NavigationItemProps) {
  return (
    <button
      className="navigation-item"
      type="button"
      aria-current={isActive ? "page" : undefined}
      aria-pressed={isActive}
      onClick={() => onSelect(item.id)}
    >
      <span className="navigation-item__icon" aria-hidden="true">
        <img src={item.iconSrc} alt="" />
      </span>
      <span className="navigation-item__label">{item.label}</span>
    </button>
  );
}
