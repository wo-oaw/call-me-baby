import { FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "../components/common/Button";
import { PageHeading } from "../components/common/PageHeading";
import { mockChildren } from "../data/mockChildren";
import { ROUTES } from "../constants/routes";

export function ChildFormPage() {
  const navigate = useNavigate(); const { childId } = useParams(); const child = mockChildren.find((item) => String(item.id) === childId);
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); navigate(ROUTES.children); };
  return <div className="page-stack narrow-page"><PageHeading eyebrow={child ? "EDIT PROFILE" : "NEW PROFILE"} title={child ? `${child.name} 정보 수정` : "아이 추가"} description="아이와 더 가까운 통화를 위해 정보를 알려주세요." /><form className="form-card" onSubmit={submit}><div className="form-section"><div className="form-section-heading"><h2>프로필 정보</h2><p>통화 화면과 그림일기에 표시되는 정보예요.</p></div><div className="profile-upload-placeholder"><span>☻</span><strong>프로필 이미지</strong><small>이미지 업로드 예정</small></div><div className="form-grid"><label className="field"><span>이름 <b>*</b></span><input name="name" defaultValue={child?.name} required placeholder="아이 이름" /></label><label className="field"><span>생년월일 <b>*</b></span><input name="birthDate" type="date" defaultValue={child?.birthDate} required /></label><label className="field field-full"><span>아이를 소개해주세요</span><textarea name="relationship" rows={4} defaultValue={child?.relationship} placeholder="좋아하는 것, 성격 등을 적어주세요." /></label></div></div><div className="form-actions"><Button variant="ghost" to={ROUTES.children}>취소</Button><Button type="submit">저장하기</Button></div></form></div>;
}
