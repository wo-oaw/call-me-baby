import { Link } from "react-router-dom";
import { Button } from "../components/common/Button";
import { DiaryCard } from "../components/common/DiaryCard";
import { mockChildren } from "../data/mockChildren";
import { mockDiaries } from "../data/mockDiaries";
import { ROUTES } from "../constants/routes";

export function HomePage() {
  return (
    <div>
      <Button to={ROUTES.callPrepare}>영상통화 준비하기 </Button>
      <section className="section-block"><div className="section-heading-row"><Link className="text-link" to={ROUTES.diary}>전체 보기 →</Link></div></section>
    </div>
  );
}
