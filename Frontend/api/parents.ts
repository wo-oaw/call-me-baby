import { ApiClientError, requestApiData } from "./apiClient";

function isAccountInactive(error: unknown) {
  return (
    error instanceof ApiClientError && error.code === "ACCOUNT_INACTIVE"
  );
}

function withdrawalNetworkError() {
  return new ApiClientError(
    "회원탈퇴 처리 결과를 확인하지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.",
    0,
    "NETWORK_ERROR",
  );
}

export async function deactivateCurrentParent() {
  try {
    await requestApiData("/api/parents/me", { method: "DELETE" });
    return;
  } catch (error) {
    // A repeated request with a still-valid access token is already complete.
    if (isAccountInactive(error)) return;
    if (!(error instanceof TypeError)) throw error;
  }

  // A proxy or browser can lose the DELETE response after the server commits
  // the deactivation. Verify the account before showing a failure to the user.
  try {
    await requestApiData("/api/parents/me");
  } catch (error) {
    if (isAccountInactive(error)) return;
    if (error instanceof TypeError) throw withdrawalNetworkError();
    throw error;
  }

  // The first request did not reach the server. DELETE is idempotent, so one
  // retry is safe after confirming that the account is still active.
  try {
    await requestApiData("/api/parents/me", { method: "DELETE" });
  } catch (error) {
    if (isAccountInactive(error)) return;
    if (error instanceof TypeError) throw withdrawalNetworkError();
    throw error;
  }
}
