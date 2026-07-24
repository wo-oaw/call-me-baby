"use client";

import { BrowserRouter, MemoryRouter } from "react-router-dom";
import { AppRoutes } from "./router/AppRoutes";

type CallMeBabyAppProps = { initialPath?: string };

export default function CallMeBabyApp({ initialPath = "/" }: CallMeBabyAppProps) {
  if (typeof window === "undefined") {
    return (
      <MemoryRouter initialEntries={[initialPath]}>
        <AppRoutes />
      </MemoryRouter>
    );
  }

  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
