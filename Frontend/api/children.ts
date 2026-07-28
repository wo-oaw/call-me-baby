import { refreshAccessToken } from "./auth";
import { getAccessToken, setAccessToken } from "../auth/authStorage";
import { CHILD_CHARACTERS } from "../constants/figmaAssets";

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

type ChildInterest = {
  id: number;
  name: string;
  category: string;
  source: string;
  status: string;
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

async function getInterestsForChild(childId: number) {
  return parseChildInterests(
    await requestData(`/api/children/${childId}/interests`),
  );
}

export async function getChildren(): Promise<Child[]> {
  const data = await requestData("/api/children");

  if (!isRecord(data) || !Array.isArray(data.items)) {
    throw new ChildApiError("아이 목록 응답 형식을 확인해 주세요.", 200);
  }

  const children = data.items.map(parseBackendChild);
  return Promise.all(
    children.map(async (child) =>
      toChild(child, await getInterestsForChild(child.id)),
    ),
  );
}

export async function getChild(childId: number): Promise<Child> {
  const [child, interests] = await Promise.all([
    requestData(`/api/children/${childId}`).then(parseBackendChild),
    getInterestsForChild(childId),
  ]);

  return toChild(child, interests);
}

export async function getInterestOptions(): Promise<InterestOption[]> {
  const responses = await Promise.all([
    requestData("/api/interests?default=true&active=true"),
    requestData("/api/interests?default=false&active=true"),
  ]);

  return responses.flatMap((data) => {
    if (!isRecord(data) || !Array.isArray(data.items)) {
      throw new ChildApiError("관심사 목록 응답 형식을 확인해 주세요.", 200);
    }

    return data.items.map((item) => {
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
  });
}

async function replaceInterests(childId: number, interestIds: number[]) {
  await requestData(`/api/children/${childId}/interests`, {
    method: "PUT",
    body: JSON.stringify({ interestIds }),
  });
}

export async function createChild(input: ChildMutationInput): Promise<Child> {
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

  await replaceInterests(child.id, input.interestIds);
  return getChild(child.id);
}

export async function updateChild(
  childId: number,
  input: ChildMutationInput,
): Promise<Child> {
  await requestData(`/api/children/${childId}`, {
    method: "PATCH",
    body: JSON.stringify({
      name: input.name,
      birthDate: input.birthDate,
      gender: toBackendGender(input.gender),
      profileImageKey: toProfileImageKey(input.profileImageKey),
    }),
  });
  await replaceInterests(childId, input.interestIds);
  return getChild(childId);
}

export async function deleteChild(childId: number): Promise<void> {
  await requestData(`/api/children/${childId}`, { method: "DELETE" });
}
