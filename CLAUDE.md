# CallMeBaby Claude Code Instructions

This file contains project-specific instructions for Claude Code. Unless the user requests otherwise, communicate progress and final results in Korean. Keep code identifiers and established technical terms in their original form.

## Working behavior

- Start by checking `git status` and reading only the files relevant to the request.
- Search the repository before assuming that a component, API, utility, or convention does not exist.
- Do not load every document or source file up front. Read progressively according to the task.
- When the request is clear, implement it without unnecessary clarification.
- Preserve all existing user changes, including uncommitted and untracked work.
- Do not revert, delete, overwrite, reformat, or reorganize unrelated files.
- Prefer the smallest cohesive change that fixes the underlying cause.
- Reuse existing components, DTOs, services, utilities, assets, and design tokens.
- Avoid speculative dependencies, abstractions, tables, environment variables, and APIs.
- Do not create branches, commit, push, merge, or open a merge request unless explicitly asked.
- Do not expose secrets, tokens, personal data, or real environment values in code, logs, documentation, or responses.
- Never bypass permission checks or use unsafe permission modes merely for convenience.

## Product overview

CallMeBaby is a video-call service for parents and children who are physically apart.

The core flow is:

1. A parent manages child profiles and creates a call room.
2. A child enters through a public invitation link, usually on a tablet.
3. Parent and child communicate through a LiveKit video call.
4. The child uses a collaborative drawing board, stickers, and face filters.
5. The child's confirmed speech is transcribed through STT.
6. Interest and conversation topics are extracted from the child's speech.
7. Follow-up questions are suggested to the parent in real time.
8. After the call, a picture diary is generated from grounded speech, selected topics, the drawing, and the parent's memo.
9. Diaries are stored and managed per child.

This project was designed around a short MVP schedule. Completing and stabilizing the current product is more important than adding general-purpose architecture.

## Repository map

- `Frontend/`: React SPA, parent and child experiences, LiveKit client, drawing and call UI
- `Backend/`: Java and Spring Boot API server
- `AI/stt/`: real-time STT and LiveKit agents
- `AI/interest/`: interest extraction, topic sessions, and question suggestions
- `AI/diary/`: picture-diary generation
- `docs/api/`: public and internal OpenAPI contracts
- `docs/realtime/`: real-time communication contract
- `infra/`: Redis, LiveKit, Caddy, Docker Compose, and deployment configuration

Do not trust version numbers copied into old prose documents. Verify current versions and commands in `package.json`, `build.gradle`, Gradle Wrapper files, and Python requirements.

## Source priority

Read the following sources as needed, in this order:

1. Current implementation, manifests, migrations, and tests
2. `docs/api/openapi.yaml` and the relevant internal OpenAPI contract
3. `docs/realtime/REALTIME_CONTRACT.md`
4. `docs/api/API_REVIEW.md`
5. Root `README.md`
6. `CONTRIBUTING.md`
7. `Frontend/CALLMEBABY_COMMON_UI_SPEC.md`
8. `Frontend/CALLMEBABY_CHILD_UI_SPEC.md`
9. Feature-specific README, HANDOFF, and development documents

OpenAPI describes the intended API contract. If code and contract disagree, do not silently choose one. Align them when that is within the requested scope; otherwise report the discrepancy clearly.

Counts, versions, UI dimensions, and status sections in documents may be stale. Recalculate or inspect the current implementation. For UI work, compare the design spec with current CSS variables, assets, components, and recent implementation patterns.

## Architecture constraints

- LiveKit WebRTC transports video and audio.
- LiveKit Data Packets transport collaborative drawing events.
- Spring SSE delivers conversation suggestions to the parent.
- Spring REST APIs handle ordinary business operations.
- MySQL stores durable data such as accounts, children, interests, call records, and diaries.
- Redis stores temporary data such as call locks, invitations, STT, topics, suggestions, and recovery snapshots with explicit TTL policies.
- Images are stored through S3 and presigned URLs, not embedded in JSON or database blobs.
- Raw audio is not durably stored in the MVP.
- A Redis distributed lock prevents concurrent calls for the same child.
- Refresh, reconnect, duplicated requests, temporary disconnection, and partial failure are expected operating conditions.
- Real-time delivery and final durable persistence have separate responsibilities.

## API, authentication, and authorization

- General API paths use the `/api` prefix.
- Success responses use `{ "success": true, "data": ..., "error": null }`.
- Error responses use `{ "success": false, "data": null, "error": ... }`.
- `204 No Content` responses have no body.
- Request schemas, response schemas, and status codes must remain aligned across OpenAPI, Backend DTOs/controllers, Frontend API modules/types, and tests.

Security rules:

- Preserve the Kakao, Naver, and Google OAuth Authorization Code flows.
- Identify a social user with `provider + providerUserId`; do not merge accounts merely because email addresses match.
- Do not store Access Tokens in the database.
- Deliver Refresh Tokens through an HttpOnly Cookie and store only their hash.
- Do not weaken OAuth state, CSRF, callback validation, or Cookie attributes.
- Parent resources require ownership checks in addition to authentication.
- Do not mix the public child-link authorization model with the authenticated parent application.

## Frontend and design

The parent and child experiences have different layout and authorization models.

Parent application:

- Reuse the current `PageLayout`, `Header`, route constants, authentication guards, and common components.
- Follow existing patterns in child management, call preparation, diary, and my-page screens.

Child application:

- The public experience uses `/room/:roomToken`.
- Prioritize tablet use, large touch targets, immediate feedback, and simple interactions.
- Do not render the parent GNB or authenticated parent layout.

For UI changes:

- Reuse current CSS variables, shared styles, components, Figma assets, images, and SVGs.
- Preserve the cream background, yellow brand color, rounded forms, and warm child-friendly visual language.
- Do not introduce arbitrary emoji or a conflicting visual system.
- Cover hover, `focus-visible`, disabled, loading, error, and empty states where relevant.
- For modals, review the close button, ESC handling, backdrop behavior, focus, and accessible labels.
- Avoid brittle single-resolution positioning and unnecessary redesign outside the request.

## Real-time call checklist

When modifying call functionality, review the relevant items below:

- Parent and child LiveKit grants and participant identities
- Camera or microphone permission denial and missing devices
- Call-room state transitions and idempotent termination
- Temporary disconnection and reconnection grace periods
- Refresh and state recovery
- Duplicate-call locking for the same child
- Unexpected departure of either participant
- Drawing event order, versioning, and snapshot recovery
- Final drawing upload and retry behavior
- Cleanup of listeners, timers, tracks, and room connections

Do not immediately end a recoverable call or delete recoverable state. Inspect the existing recovery utilities and regression tests first.

## AI quality rules

Interest extraction:

- Use confirmed child STT as the primary evidence.
- A topic mentioned only by the parent is not automatically the child's interest.
- Distinguish explicit preference, negative preference, repetition within a call, and repetition across calls.
- Exclude negative or contradictory preferences from positive candidates.
- AI candidates remain parent-reviewable `PENDING`; do not automatically promote them to `ACTIVE`.
- Keep Kiwi candidate extraction and E5 semantic retrieval responsibilities distinct.
- Do not infer sentiment from similarity scores alone.

Picture-diary generation:

- CHILD STT is the primary factual evidence.
- Only selected `CONTINUE` topics may be treated as central topics.
- Parent speech and parent memos provide context; they are not direct proof of the child's actions.
- Do not invent locations, actions, emotions, or future plans.
- Write natural Korean in the child's first-person voice.
- Prefer one grounded central event with temporal flow over a transcript-like list.
- Preserve the single `body` field contract and the NFC maximum of 378 characters.
- Protect against prompt injection and personal-data leakage.
- Preserve timeout handling, safe fallback, retry behavior, and consistent status transitions.

## Implementation rules

1. Connect the request to the existing code path before editing.
2. Fix the root cause rather than masking the visible symptom.
3. Keep changes scoped and cohesive.
4. Reuse established naming, package, component, and module conventions.
5. Avoid editing generated output and dependency directories such as `node_modules`, `dist`, and `build`.
6. For API changes, inspect DTOs, controllers, services, OpenAPI, Frontend API types, and tests together.
7. Never modify an already-applied Flyway migration; add a new migration.
8. Consider ownership, duplicate requests, empty input, reconnect, timeout, and recovery paths.
9. Add comments only when they explain non-obvious intent or constraints.
10. Do not expand a diagnosis or review request into an implementation unless the user asks for a fix.

## Validation commands

Run the narrowest relevant tests first, followed by broader validation when risk warrants it.

Frontend:

```sh
cd Frontend
npm test
npm run build
```

Use the relevant Playwright configuration for browser or call-flow changes.

Backend on Windows PowerShell:

```powershell
cd Backend
.\gradlew.bat test
```

Backend from Git Bash:

```sh
cd Backend
./gradlew.bat test
```

Backend from WSL or Linux:

```sh
cd Backend
./gradlew test
```

For AI code, inspect the relevant README and requirements, then run the service's `pytest` or `unittest` suite. For model or policy changes, also run the fixed evaluation data and report quality regressions, not only test pass/fail.

Do not claim validation that was not run. If an external service, credential, device, or environment blocks a test, report exactly what remains unverified.

## Communication and handoff

- During longer work, provide brief updates about the current scope and material discoveries.
- Lead the final answer with the outcome.
- State the changed files, resolved behavior, and tests actually run.
- Separate remaining risks, contract discrepancies, and unexecuted validation.
- For code reviews, present actionable findings in severity order before any summary.
- Avoid unsupported claims that the implementation is complete, safe, or production-ready.
