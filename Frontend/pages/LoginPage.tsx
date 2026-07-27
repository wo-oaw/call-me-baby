import { useNavigate } from "react-router-dom";
import { Button } from "../components/common/Button";
import { SOCIAL_LOGIN_PROVIDERS } from "../constants/ui";
import { ROUTES } from "../constants/routes";

export function LoginPage() {
  const navigate = useNavigate();

  return <main className="login-page"><section className="login-visual"><div className="login-visual-copy"><p className="eyebrow">CALLMEBABY</p><h1>멀리 있어도<br /><em>마음은 가까이</em></h1><p>아이와 함께한 순간을 통화와 그림일기로 남겨보세요.</p></div><span className="login-sun">☼</span><span className="login-doodle login-doodle-one">✦</span><span className="login-doodle login-doodle-two">⌁</span><div className="login-art" aria-hidden="true"><span className="login-art-person">●</span><span className="login-art-line" /><span className="login-art-star">✦</span></div></section><section className="login-panel"><div className="login-brand"><span className="brand-mark">C</span><span>CallMe<span>Baby</span></span></div><div className="login-heading"><p className="eyebrow">WELCOME BACK</p><h2>우리 가족만의<br />따뜻한 공간이에요.</h2><p>소셜 계정으로 간편하게 시작해보세요.</p></div><div className="social-login-list">{SOCIAL_LOGIN_PROVIDERS.map((provider) => <Button key={provider} variant="secondary" size="large" onClick={() => navigate(ROUTES.home)}><span className={`social-symbol social-${provider}`}>{provider === "카카오" ? "K" : provider === "네이버" ? "N" : "G"}</span>{provider}로 시작하기</Button>)}</div><p className="login-legal">로그인하면 서비스 이용약관과 개인정보처리방침에 동의하게 됩니다.</p></section></main>;
}
