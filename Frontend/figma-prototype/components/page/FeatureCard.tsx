import { IconButton } from "../common/IconButton";
import type { FeatureCardData } from "../../mock/mockData";

interface FeatureCardProps {
  card: FeatureCardData;
  arrowIconSrc: string;
  isSelected: boolean;
  onSelect: (id: FeatureCardData["id"]) => void;
}

export function FeatureCard({ card, arrowIconSrc, isSelected, onSelect }: FeatureCardProps) {
  const titleId = `feature-card-${card.id}-title`;

  return (
    <article
      className={`feature-card feature-card--${card.imageVariant}${card.emphasis ? " feature-card--emphasis" : ""}${isSelected ? " is-selected" : ""}`}
      aria-labelledby={titleId}
      data-node-id={card.id === "video-call" ? "980:4474" : "980:4480"}
    >
      <div className="feature-card__header">
        <h2 id={titleId}>{card.title}</h2>
        <IconButton
          iconSrc={arrowIconSrc}
          label={`${card.title} 선택`}
          aria-pressed={isSelected}
          onClick={() => onSelect(card.id)}
        />
      </div>
      <div className="feature-card__visual">
        <img className="feature-card__image" src={card.imageSrc} alt={card.imageAlt} />
      </div>
    </article>
  );
}
