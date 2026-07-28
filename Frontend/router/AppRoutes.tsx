import { Navigate, Route, Routes } from "react-router-dom";
import { PageLayout } from "../components/layout/PageLayout";
import { ROUTES, ROUTE_PATTERNS } from "../constants/routes";
import { CallEmptyPage } from "../pages/CallEmptyPage";
import { CallWaitingPage } from "../pages/CallWaitingPage";
import { ChildFormPage } from "../pages/ChildFormPage";
import { ChildrenPage } from "../pages/ChildrenPage";
import { DiaryDetailPage } from "../pages/DiaryDetailPage";
import { DiaryPage } from "../pages/DiaryPage";
import { DrawingPage } from "../pages/DrawingPage";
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

export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/oauth/callback"
        element={<OAuthCallbackPage />}
      />

      <Route path={ROUTES.login} element={<LoginPage />} />

      <Route
        path={ROUTE_PATTERNS.childRoom}
        element={<ChildRoomPage />}
      />

      <Route element={<PageLayout />}>
        <Route
          index
          element={
            isChildPreviewMode ? (
              <Navigate to={ROUTES.childRoom("demo")} replace />
            ) : (
              <LandingPage />
            )
          }
        />

        <Route element={<ProtectedRoute />}>
          <Route path={ROUTES.home} element={<HomePage />} />
          <Route path={ROUTES.children} element={<ChildrenPage />} />
          <Route path={ROUTES.childNew} element={<ChildFormPage />} />
          <Route
            path={ROUTE_PATTERNS.childEdit}
            element={<ChildFormPage />}
          />
          <Route
            path={ROUTES.callChildren}
            element={<CallEmptyPage />}
          />
          <Route path={ROUTES.callWaiting} element={<CallWaitingPage />} />
          <Route path={ROUTES.call} element={<VideoCallPage />} />
          <Route path={ROUTES.drawing} element={<DrawingPage />} />
          <Route path={ROUTES.diary} element={<DiaryPage />} />
          <Route
            path={ROUTE_PATTERNS.diaryDetail}
            element={<DiaryDetailPage />}
          />
          <Route path={ROUTES.mypage} element={<MyPage />} />
        </Route>
      </Route>

      <Route
        path="*"
        element={<Navigate to={ROUTES.landing} replace />}
      />
    </Routes>
  );
}
