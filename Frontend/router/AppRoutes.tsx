import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { PageLayout } from "../components/layout/PageLayout";
import { ROUTES, ROUTE_PATTERNS } from "../constants/routes";
import { CallPreparePage } from "../pages/CallPreparePage";
import { CallConnectingPage } from "../pages/CallConnectingPage";
import { CallWaitingPage } from "../pages/CallWaitingPage";
import { CallInvitePage } from "../pages/CallInvitePage";
import { ChildFormPage } from "../pages/ChildFormPage";
import { ChildrenPage } from "../pages/ChildrenPage";
import { DiaryDetailPage } from "../pages/DiaryDetailPage";
import { DiaryPage } from "../pages/DiaryPage";
import { HomePage } from "../pages/HomePage";
import { LandingPage } from "../pages/LandingPage";
import { LoginPage } from "../pages/LoginPage";
import { MyPage } from "../pages/MyPage";
import { VideoCallPage } from "../pages/VideoCallPage";
import { OAuthCallbackPage } from "../pages/OAuthCallbackPage";
import { ChildRoomPage } from "../pages/ChildRoomPage";
import { ProtectedRoute } from "./ProtectedRoute";

const isChildPreviewMode =
  import.meta.env.DEV && import.meta.env.MODE === "child";

function LandingRoute() {
  const { status } = useAuth();

  if (isChildPreviewMode) {
    return <Navigate to={ROUTES.childRoom("demo")} replace />;
  }
  if (status === "loading") {
    return null;
  }
  if (status === "authenticated") {
    return <Navigate to={ROUTES.home} replace />;
  }
  return <LandingPage />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/oauth/callback" element={<OAuthCallbackPage />} />
      <Route path={ROUTES.login} element={<LoginPage />} />

      <Route path={ROUTE_PATTERNS.callInvite} element={<CallInvitePage />} />
      <Route path={ROUTE_PATTERNS.childRoom} element={<ChildRoomPage />} />

      <Route element={<ProtectedRoute />}>
        <Route path={ROUTES.callWaiting} element={<CallWaitingPage />} />
      </Route>

      <Route element={<PageLayout />}>
        <Route index element={<LandingRoute />} />
        <Route element={<ProtectedRoute />}>
          <Route path={ROUTES.home} element={<HomePage />} />
          <Route path={ROUTES.children} element={<ChildrenPage />} />
          <Route path={ROUTES.childNew} element={<ChildFormPage />} />
          <Route path={ROUTE_PATTERNS.childEdit} element={<ChildFormPage />} />
          <Route path={ROUTES.callPrepare} element={<CallPreparePage />} />
          <Route path={ROUTES.call} element={<VideoCallPage />} />
          <Route path={ROUTES.callConnecting} element={<CallConnectingPage />} />
          <Route
            path={ROUTES.drawing}
            element={<Navigate to={ROUTES.call} replace />}
          />
          <Route path={ROUTES.diary} element={<DiaryPage />} />
          <Route
            path={ROUTE_PATTERNS.diaryDetail}
            element={<DiaryDetailPage />}
          />
          <Route path={ROUTES.mypage} element={<MyPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to={ROUTES.landing} replace />} />
    </Routes>
  );
}
