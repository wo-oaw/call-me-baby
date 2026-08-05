import { requestApiData } from "./apiClient";

export async function deactivateCurrentParent() {
  await requestApiData("/api/parents/me", { method: "DELETE" });
}
