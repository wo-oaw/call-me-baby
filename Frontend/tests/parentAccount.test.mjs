import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { deactivateCurrentParent } from "../node_modules/.tmp/parents.mjs";

class MemoryStorage {
  #values = new Map();

  getItem(key) {
    return this.#values.get(key) ?? null;
  }

  removeItem(key) {
    this.#values.delete(key);
  }

  setItem(key, value) {
    this.#values.set(key, String(value));
  }
}

const originalFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.sessionStorage = new MemoryStorage();
  globalThis.localStorage = new MemoryStorage();
  globalThis.document = { cookie: "XSRF-TOKEN=withdraw-csrf" };
  globalThis.window = { dispatchEvent() {} };
  sessionStorage.setItem("accessToken", "withdraw-access-token");
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("회원탈퇴는 인증 및 CSRF 정보와 함께 부모 비활성화 API를 호출한다", async () => {
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url: String(url), init };
    return new Response(null, { status: 204 });
  };

  await deactivateCurrentParent();

  assert.equal(request.url, "http://localhost:8080/api/parents/me");
  assert.equal(request.init.method, "DELETE");
  assert.equal(request.init.credentials, "include");
  const headers = new Headers(request.init.headers);
  assert.equal(headers.get("Authorization"), "Bearer withdraw-access-token");
  assert.equal(headers.get("X-XSRF-TOKEN"), "withdraw-csrf");
});

test("회원탈퇴 실패 시 백엔드 오류 메시지를 전달한다", async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        success: false,
        error: {
          code: "ACTIVE_CALL_EXISTS",
          message: "진행 중인 통화를 종료한 뒤 다시 시도해 주세요.",
        },
      }),
      { status: 409, headers: { "Content-Type": "application/json" } },
    );

  await assert.rejects(
    deactivateCurrentParent(),
    (error) => {
      assert.equal(error.status, 409);
      assert.equal(error.code, "ACTIVE_CALL_EXISTS");
      assert.equal(
        error.message,
        "진행 중인 통화를 종료한 뒤 다시 시도해 주세요.",
      );
      return true;
    },
  );
});

test("탈퇴 응답이 유실되어도 비활성 계정이면 성공으로 처리한다", async () => {
  let requestCount = 0;
  globalThis.fetch = async () => {
    requestCount += 1;
    if (requestCount === 1) {
      throw new TypeError("Failed to fetch");
    }
    return new Response(
      JSON.stringify({
        success: false,
        error: {
          code: "ACCOUNT_INACTIVE",
          message: "비활성화된 계정입니다.",
        },
      }),
      { status: 403, headers: { "Content-Type": "application/json" } },
    );
  };

  await deactivateCurrentParent();

  assert.equal(requestCount, 2);
});
