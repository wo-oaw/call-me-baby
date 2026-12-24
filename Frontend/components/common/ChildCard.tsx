import { FIGMA_ASSETS } from "../../constants/figmaAssets";
import { ROUTES } from "../../constants/routes";
import { Button } from "./Button";

type ChildCardChild = {
  id: number;
  name: string;
  birthDate: string;
  profileImage: string | null;
  accent: "yellow" | "purple" | "green";
  gender?: "female" | "male" | "none";
  tags?: string[];
};

type ChildCardProps = {
  child: ChildCardChild;
};

const GENDER_LABELS: Record<NonNullable<ChildCardChild["gender"]>, string> = {
  female: "여",
  male: "남",
  none: "",
};

function getAge(birthDate: string) {
  const [year, month, day] = birthDate.split("-").map(Number);
  if (![year, month, day].every(Number.isFinite)) return "";

  const today = new Date();
  let age = today.getFullYear() - year;
  const birthdayPassed = today.getMonth() + 1 > month || (today.getMonth() + 1 === month && today.getDate() >= day);
  if (!birthdayPassed) age -= 1;
  return age >= 0 ? `${age}세` : "";
}

export function ChildCard({ child }: ChildCardProps) {
  const age = getAge(child.birthDate);
  const gender = child.gender ? GENDER_LABELS[child.gender] : "";
  const ageAndGender = [age, gender].filter(Boolean).join(" ∙ ");
  const tags = child.tags ?? [];
  const visibleTags = tags.slice(0, 3);
  const hiddenTags = tags.slice(3);
  const hasBakedBorder = child.profileImage === FIGMA_ASSETS.childCharacters[6];

  return (
    <article className={`child-card accent-${child.accent}`}>
      <div className="child-card-main">
        <div className={`child-card-avatar ${hasBakedBorder ? "child-card-avatar-has-baked-border" : ""}`} aria-label={`${child.name} 프로필 이미지`} role="img">
          <img
            src={child.profileImage || FIGMA_ASSETS.registerAvatar}
            className={child.profileImage ? "" : "child-card-placeholder-image"}
            alt=""
          />
        </div>
        <div className="child-card-content">
          <div className="child-card-heading">
            <h2>{child.name}</h2>
            {ageAndGender && <span className="child-card-age">{ageAndGender}</span>}
          </div>
          {tags.length > 0 && (
            <div className="child-card-tags" aria-label="아이의 특징">
              {visibleTags.map((tag) => <span key={tag}>{tag}</span>)}
              {hiddenTags.length > 0 && (
                <span
                  className="child-card-tags-more"
                  tabIndex={0}
                  aria-label={`추가 아이의 특징 ${hiddenTags.join(", ")}`}
                >
                  +{hiddenTags.length}
                  <span className="child-card-hidden-tags" role="tooltip">
                    {hiddenTags.map((tag) => (
                      <span className="child-card-hidden-tag" key={tag}>{tag}</span>
                    ))}
                  </span>
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      <Button className="child-card-edit" variant="ghost" to={ROUTES.childEdit(child.id)}>
        수정
      </Button>
    </article>
  );
}
