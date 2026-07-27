import { Button } from "../components/common/Button";
import { ROUTES } from "../constants/routes";
import noChildEmptyImage from "../src/assets/call/no-child-empty.png";
import "../styles/call-empty.css";

export function CallEmptyPage() {
  return (
    <div className="call-empty-page">
      <section className="call-empty-card" aria-labelledby="call-empty-title">
        <img
          className="call-empty-image"
          src={noChildEmptyImage}
          alt="아이와 영상통화를 준비하는 캐릭터"
        />
        <h1 id="call-empty-title">아직 등록된 아이가 없어요</h1>
        <p>아이를 등록하면 성장 기록과 추억을 한곳에서 관리할 수 있어요.</p>
        <Button className="call-empty-register-button" to={ROUTES.childNew}>
          + 아이 등록하기
        </Button>
      </section>
    </div>
  );
}
