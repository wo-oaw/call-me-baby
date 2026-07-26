import { useState } from "react";
import { DiaryCard } from "../components/common/DiaryCard";
import { EmptyState } from "../components/common/EmptyState";
import { PageHeading } from "../components/common/PageHeading";
import { mockChildren } from "../data/mockChildren";
import { mockDiaries } from "../data/mockDiaries";

export function DiaryPage() { const [childId, setChildId] = useState("all"); const diaries = childId === "all" ? mockDiaries : mockDiaries.filter((diary) => String(diary.childId) === childId); return <div className="page-stack"><PageHeading eyebrow="MEMORY DIARY" title="그림일기" description="아이와 함께한 통화가 소중한 이야기로 남아있어요." /><div className="filter-card"><label className="filter-field"><span>아이 선택</span><select value={childId} onChange={(event) => setChildId(event.target.value)}><option value="all">모든 아이</option>{mockChildren.map((child) => <option key={child.id} value={child.id}>{child.name}</option>)}</select></label><div className="date-placeholder"><span>최근 기록</span><span>⌄</span></div></div>{diaries.length ? <div className="diary-grid">{diaries.map((diary) => <DiaryCard key={diary.id} diary={diary} child={mockChildren.find((child) => child.id === diary.childId)} />)}</div> : <EmptyState title="아직 그림일기가 없어요." description="아이와 첫 통화를 시작해보세요." />}</div>; }
