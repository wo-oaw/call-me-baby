import { BrowserRouter } from "react-router-dom";
import { AppRoutes } from "./router/AppRoutes";

export default function CallMeBabyApp() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
