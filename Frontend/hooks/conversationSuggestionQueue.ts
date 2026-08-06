import type { ConversationSuggestion } from "../api/conversationSuggestions";

export function isConversationSuggestionExpired(
  item: ConversationSuggestion,
  now = Date.now(),
) {
  if (item.exposedAt || !item.expiresAt) return false;
  const expiresAt = Date.parse(item.expiresAt);
  return Number.isFinite(expiresAt) && expiresAt <= now;
}

export function sortConversationSuggestions(items: ConversationSuggestion[]) {
  return [...items].sort((left, right) => {
    const exposureDifference = Number(Boolean(right.exposedAt)) -
      Number(Boolean(left.exposedAt));
    if (exposureDifference !== 0) return exposureDifference;
    if (left.priority !== right.priority) return right.priority - left.priority;
    const rightCreatedAt = Date.parse(right.createdAt ?? "");
    const leftCreatedAt = Date.parse(left.createdAt ?? "");
    return (Number.isFinite(rightCreatedAt) ? rightCreatedAt : 0) -
      (Number.isFinite(leftCreatedAt) ? leftCreatedAt : 0);
  });
}

export function mergeConversationSuggestions(
  current: ConversationSuggestion[],
  incoming: ConversationSuggestion[],
  now = Date.now(),
) {
  const merged = new Map(current.map((item) => [item.suggestionId, item]));
  incoming
    .filter((item) => item.status === "AVAILABLE")
    .forEach((item) => merged.set(item.suggestionId, item));
  return sortConversationSuggestions(
    Array.from(merged.values()).filter(
      (item) =>
        item.status === "AVAILABLE" &&
        !isConversationSuggestionExpired(item, now),
    ),
  );
}
