import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { DesktopViewportGuard } from "./components/common/DesktopViewportGuard";
import { AppRoutes } from "./router/AppRoutes";

export default function CallMeBabyApp() {
  return (
    <>
      <DesktopViewportGuard />
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </>
  );
}
