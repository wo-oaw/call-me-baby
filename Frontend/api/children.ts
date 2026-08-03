import { ensureCsrfToken, refreshAccessToken } from "./auth";
import { getAccessToken, setAccessToken } from "../auth/authStorage";
import { CHILD_CHARACTERS } from "../constants/figmaAssets";
import { saveStoredChildren } from "../data/childrenStorage";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

type ApiErrorBody = {
  code?: string;
  message?: string;
};

type BackendGender = "MALE" | "FEMALE" | null;

type BackendChild = {
  id: number;
  name: string;
  birthDate: string;
  gender: BackendGender;
  profileImageKey: string | null;
};

export type ChildInterest = {
  id: number;
  name: string;
  category: string;
  source: string;
  status: string;
};

export type InterestSuggestion = {
  childId: number;
  interestId: number;
  name: string;
  category: string;
  confidence: number | null;
  status: string;
  source: string;
};

export type ChildGender = "female" | "male" | "none";

export type Child = {
  id: number;
  name: string;
  birthDate: string;
  gender: ChildGender;
  profileImage: string | null;
  interestIds: number[];
  tags: string[];
  accent: "yellow" | "purple" | "green";
};

export type InterestOption = {
  id: number;
  name: string;
  category: string;
};

export type ChildMutationInput = {
  name: string;
  birthDate: string;
  gender: ChildGender;
  profileImageKey: string | null;
  interestIds: number[];
};

const MOCK_CHILDREN_STORAGE_KEY = "callmebaby.mock-api.children.v2";
const interestOptionsById = new Map<number, InterestOption>();

const DEFAULT_MOCK_CHILDREN: Child[] = [
  {
    id: 1,
    name: "서윤",
    birthDate: "2021-05-12",
    gender: "female",
    profileImage: CHILD_CHARACTERS[0],
    interestIds: [],
    tags: [],
    accent: "yellow",
  },
  {
    id: 2,
    name: "하준",
    birthDate: "2019-11-03",
    gender: "male",
    profileImage: CHILD_CHARACTERS[3],
    interestIds: [],
    tags: [],
    accent: "purple",
  },
];

function isMockChildrenApiEnabled() {
  return (
    import.meta.env.DEV &&
    import.meta.env.VITE_USE_MOCK_API === "true"
  );
}

function syncChildrenForCalls(children: Child[]) {
  saveStoredChildren(
    children.map((child) => ({
      id: child.id,
      name: child.name,
      nickname: child.name,
      birthDate: child.birthDate,
      relationship: "",
      profileImage: child.profileImage,
      avatar: "",
      accent: child.accent,
      gender: child.gender,
      tags: child.tags,
    })),
  );
}

function readMockChildren(): Child[] {
  if (typeof window === "undefined") {
    return DEFAULT_MOCK_CHILDREN.map((child) => ({ ...child }));
  }

  try {
    const stored = window.sessionStorage.getItem(MOCK_CHILDREN_STORAGE_KEY);
    const children = stored
      ? (JSON.parse(stored) as Child[])
      : DEFAULT_MOCK_CHILDREN.map((child) => ({ ...child }));

    if (!stored) {
      window.sessionStorage.setItem(
        MOCK_CHILDREN_STORAGE_KEY,
        JSON.stringify(children),
      );
    }

    syncChildrenForCalls(children);
    return children;
  } catch {
    const children = DEFAULT_MOCK_CHILDREN.map((child) => ({ ...child }));
    syncChildrenForCalls(children);
    return children;
  }
}

function writeMockChildren(children: Child[]) {
  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(
      MOCK_CHILDREN_STORAGE_KEY,
      JSON.stringify(children),
    );
  }
  syncChildrenForCalls(children);
}

function getMockInterestDetails(interestIds: number[]) {
  const interests = interestIds
    .map((interestId) => interestOptionsById.get(interestId))
    .filter((interest): interest is InterestOption => Boolean(interest));

  return {
    interestIds: interests.map((interest) => interest.id),
    tags: interests.map((interest) => interest.name),
  };
}

function createMockChild(input: ChildMutationInput): Child {
  const children = readMockChildren();
  const nextId = children.reduce((maxId, child) => Math.max(maxId, child.id), 0) + 1;
  const interests = getMockInterestDetails(input.interestIds);
  const accents = ["yellow", "purple", "green"] as const;
  const child: Child = {
    id: nextId,
    name: input.name,
    birthDate: input.birthDate,
    gender: input.gender,
    profileImage: input.profileImageKey,
    interestIds: interests.interestIds,
    tags: interests.tags,
    accent: accents[nextId % accents.length],
  };

  writeMockChildren([...children, child]);
  return child;
}

function updateMockChild(
  childId: number,
  input: ChildMutationInput,
): Child {
  const children = readMockChildren();
  const current = children.find((child) => child.id === childId);
  if (!current) {
    throw new ChildApiError("아이 정보를 찾을 수 없어요.", 404, "NOT_FOUND");
  }

  const interests = getMockInterestDetails(input.interestIds);
  const updated: Child = {
    ...current,
    name: input.name,
    birthDate: input.birthDate,
    gender: input.gender,
    profileImage: input.profileImageKey,
    interestIds: interests.interestIds,
    tags: interests.tags,
  };

  writeMockChildren(
    children.map((child) => (child.id === childId ? updated : child)),
  );
  return updated;
}

export class ChildApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ChildApiError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getCsrfToken() {
  if (typeof document === "undefined") return null;

  const cookie = document.cookie
    .split("; ")
    .find((item) => item.startsWith("XSRF-TOKEN="));

  return cookie
    ? decodeURIComponent(cookie.slice("XSRF-TOKEN=".length))
    : null;
}

function getHeaders(hasBody = false) {
  const token = getAccessToken();
  const headers = new Headers();

  if (!token) {
    throw new ChildApiError("로그인이 필요합니다.", 401, "UNAUTHORIZED");
  }

  headers.set("Authorization", `Bearer ${token}`);
  if (hasBody) headers.set("Content-Type", "application/json");

  const csrfToken = getCsrfToken();
  if (csrfToken) headers.set("X-XSRF-TOKEN", csrfToken);

  return headers;
}

async function readBody(response: Response) {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function getApiError(body: unknown): ApiErrorBody {
  if (!isRecord(body) || !isRecord(body.error)) return {};

  return {
    code: typeof body.error.code === "string" ? body.error.code : undefined,
    message:
      typeof body.error.message === "string"
        ? body.error.message
        : undefined,
  };
}

async function requestData(
  path: string,
  init: RequestInit = {},
): Promise<unknown> {
  const hasBody = init.body !== undefined;
  const send = () =>
    fetch(`${API_BASE_URL}${path}`, {
      ...init,
      credentials: "include",
      headers: getHeaders(hasBody),
    });

  const method = (init.method ?? "GET").toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    await ensureCsrfToken();
  }

  let response = await send();

  if (response.status === 401) {
    try {
      setAccessToken(await refreshAccessToken());
      response = await send();
    } catch {
      // Preserve the original API response so callers receive its error code.
    }
  }

  const body = await readBody(response);
  const apiError = getApiError(body);

  if (!response.ok) {
    throw new ChildApiError(
      apiError.message ?? "아이 정보를 처리하지 못했습니다.",
      response.status,
      apiError.code,
    );
  }

  if (response.status === 204) return null;

  if (!isRecord(body) || body.success !== true || body.data === undefined) {
    throw new ChildApiError(
      "아이 정보 응답 형식을 확인해 주세요.",
      response.status,
    );
  }

  return body.data;
}

function parseBackendChild(value: unknown): BackendChild {
  if (
    !isRecord(value) ||
    typeof value.id !== "number" ||
    typeof value.name !== "string" ||
    typeof value.birthDate !== "string" ||
    (value.gender !== null &&
      value.gender !== "MALE" &&
      value.gender !== "FEMALE") ||
    (value.profileImageKey !== null &&
      typeof value.profileImageKey !== "string")
  ) {
    throw new ChildApiError("아이 정보 응답 형식을 확인해 주세요.", 200);
  }

  return {
    id: value.id,
    name: value.name,
    birthDate: value.birthDate,
    gender: value.gender,
    profileImageKey: value.profileImageKey,
  };
}

function parseChildInterests(value: unknown): ChildInterest[] {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw new ChildApiError("관심사 응답 형식을 확인해 주세요.", 200);
  }

  return value.items.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.id !== "number" ||
      typeof item.name !== "string" ||
      typeof item.category !== "string" ||
      typeof item.source !== "string" ||
      typeof item.status !== "string"
    ) {
      throw new ChildApiError("관심사 응답 형식을 확인해 주세요.", 200);
    }

    return {
      id: item.id,
      name: item.name,
      category: item.category,
      source: item.source,
      status: item.status,
    };
  });
}

function toChild(child: BackendChild, interests: ChildInterest[]): Child {
  const activeInterests = interests.filter((interest) => interest.status === "ACTIVE");
  const accents = ["yellow", "purple", "green"] as const;

  return {
    id: child.id,
    name: child.name,
    birthDate: child.birthDate,
    gender:
      child.gender === "FEMALE"
        ? "female"
        : child.gender === "MALE"
          ? "male"
          : "none",
    profileImage: resolveProfileImage(child.profileImageKey),
    interestIds: activeInterests.map((interest) => interest.id),
    tags: activeInterests.map((interest) => interest.name),
    accent: accents[Math.abs(child.id) % accents.length],
  };
}

function resolveProfileImage(profileImageKey: string | null) {
  if (!profileImageKey) return null;

  const characterMatch = /^character-(\d{2})$/.exec(profileImageKey);
  if (characterMatch) {
    return CHILD_CHARACTERS[Number(characterMatch[1]) - 1] ?? null;
  }

  const profileImageBaseUrl = import.meta.env.VITE_PROFILE_IMAGE_BASE_URL;
  if (
    profileImageBaseUrl &&
    !profileImageKey.startsWith("/") &&
    !/^https?:\/\//.test(profileImageKey)
  ) {
    return `${profileImageBaseUrl.replace(/\/$/, "")}/${profileImageKey}`;
  }

  return profileImageKey;
}

function toProfileImageKey(profileImage: string | null) {
  if (!profileImage) return null;

  const characterIndex = CHILD_CHARACTERS.findIndex(
    (character) => character === profileImage,
  );
  return characterIndex >= 0
    ? `character-${String(characterIndex + 1).padStart(2, "0")}`
    : profileImage;
}

function toBackendGender(gender: ChildGender): BackendGender {
  if (gender === "female") return "FEMALE";
  if (gender === "male") return "MALE";
  return null;
}

export async function getChildInterests(childId: number) {
  return parseChildInterests(
    await requestData(`/api/children/${childId}/interests`),
  );
}

export async function getChildren(): Promise<Child[]> {
  if (isMockChildrenApiEnabled()) {
    return readMockChildren();
  }

  const data = await requestData("/api/children");

  if (!isRecord(data) || !Array.isArray(data.items)) {
    throw new ChildApiError("아이 목록 응답 형식을 확인해 주세요.", 200);
  }

  const children = data.items.map(parseBackendChild);
  const result = await Promise.all(
    children.map(async (child) =>
      toChild(child, await getChildInterests(child.id)),
    ),
  );
  syncChildrenForCalls(result);
  return result;
}

export async function getChild(childId: number): Promise<Child> {
  if (isMockChildrenApiEnabled()) {
    const child = readMockChildren().find((item) => item.id === childId);
    if (!child) {
      throw new ChildApiError("아이 정보를 찾을 수 없어요.", 404, "NOT_FOUND");
    }
    return child;
  }

  const [child, interests] = await Promise.all([
    requestData(`/api/children/${childId}`).then(parseBackendChild),
    getChildInterests(childId),
  ]);

  return toChild(child, interests);
}

export async function getInterestOptions(): Promise<InterestOption[]> {
  const data = await requestData("/api/interests?default=true&active=true");
  if (!isRecord(data) || !Array.isArray(data.items)) {
    throw new ChildApiError("관심사 목록 응답 형식을 확인해 주세요.", 200);
  }

  const interests = data.items.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.id !== "number" ||
      typeof item.name !== "string" ||
      typeof item.category !== "string"
    ) {
      throw new ChildApiError("관심사 목록 응답 형식을 확인해 주세요.", 200);
    }

    return { id: item.id, name: item.name, category: item.category };
  });

  interestOptionsById.clear();
  interests.forEach((interest) => interestOptionsById.set(interest.id, interest));
  return interests;
}

export async function getInterestSuggestions(
  childId: number,
): Promise<InterestSuggestion[]> {
  const data = await requestData(
    `/api/children/${childId}/interest-suggestions`,
  );
  if (!isRecord(data) || !Array.isArray(data.items)) {
    throw new ChildApiError("추천 관심사 응답 형식을 확인해 주세요.", 200);
  }

  return data.items.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.childId !== "number" ||
      typeof item.interestId !== "number" ||
      typeof item.name !== "string" ||
      typeof item.category !== "string" ||
      (item.confidence !== null && typeof item.confidence !== "number") ||
      typeof item.status !== "string" ||
      typeof item.source !== "string"
    ) {
      throw new ChildApiError("추천 관심사 응답 형식을 확인해 주세요.", 200);
    }

    return {
      childId: item.childId,
      interestId: item.interestId,
      name: item.name,
      category: item.category,
      confidence: item.confidence,
      status: item.status,
      source: item.source,
    };
  });
}

export async function replaceChildInterests(
  childId: number,
  interestIds: number[],
) {
  await requestData(`/api/children/${childId}/interests`, {
    method: "PUT",
    body: JSON.stringify({
      interestIds,
    }),
  });
}

export async function createChild(input: ChildMutationInput): Promise<Child> {
  if (isMockChildrenApiEnabled()) {
    return createMockChild(input);
  }

  const data = await requestData("/api/children", {
    method: "POST",
    body: JSON.stringify({
      name: input.name,
      birthDate: input.birthDate,
      gender: toBackendGender(input.gender),
      profileImageKey: toProfileImageKey(input.profileImageKey),
    }),
  });
  const child = parseBackendChild(data);

  await replaceChildInterests(child.id, input.interestIds);
  return getChild(child.id);
}

export async function updateChild(
  childId: number,
  input: ChildMutationInput,
): Promise<Child> {
  if (isMockChildrenApiEnabled()) {
    return updateMockChild(childId, input);
  }

  await requestData(`/api/children/${childId}`, {
    method: "PATCH",
    body: JSON.stringify({
      name: input.name,
      birthDate: input.birthDate,
      gender: toBackendGender(input.gender),
      profileImageKey: toProfileImageKey(input.profileImageKey),
    }),
  });
  await replaceChildInterests(childId, input.interestIds);
  return getChild(childId);
}

export async function deleteChild(childId: number): Promise<void> {
  if (isMockChildrenApiEnabled()) {
    const children = readMockChildren();
    writeMockChildren(children.filter((child) => child.id !== childId));
    return;
  }

  await requestData(`/api/children/${childId}`, { method: "DELETE" });
}
