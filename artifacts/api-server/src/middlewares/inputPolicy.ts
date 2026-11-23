import type { RequestHandler } from "express";
import { z } from "zod/v4";
import { HttpError } from "../lib/params";
import { editableRecord } from "../lib/editableRecord";
import { getUserId } from "./auth";
import { isDeepStrictEqual } from "node:util";

type Policy = { method: string; path: string; fields: readonly string[] };
const policies: Policy[] = [];
function add(method: string, path: string, fields: string) {
  policies.push({ method, path, fields: fields.split(" ").filter(Boolean) });
}
function resource(path: string, fields: string, updateFields = fields, updateMethod = "PUT") {
  add("POST", path, fields);
  add(updateMethod, `${path}/:id`, updateFields);
}
// Explicit screen-editable fields. Unknown/privileged fields are stripped, never
// rejected: deployed iOS clients may still send their complete cached row.
resource("/intentions", "text date order", "text order isCompleted");
resource("/habits", "name description category icon targetDays");
resource("/goals", "title description category progress targetDate color", "title description category progress targetDate color isCompleted");
resource("/events", "title description type startTime endTime isRecurring recurringPattern windowType color");
resource("/gratitude", "date item1 item2 item3 reflection", "item1 item2 item3 reflection");
resource("/journal", "date content mood affirmation promptId promptText");
resource("/affirmations", "text date isFavorited");
resource("/legacy-letters", "title content recipientName recipientRelation mediaType mediaUrl mediaDurationSec promptText triggerType triggerDate milestone");
resource("/people", "name relationship bio photoUrl birthday lostDate note anniversary anniversaryLabel reconnectDays customReminders");
resource("/family-members", "name relation birthDate deathDate birthplace affiliation photoUrl notes");
resource("/family-members/:memberId/moments", "date type title description");
resource("/people/:personId/moments", "date type title description");
resource("/community", "title description category startDate endDate startTime endTime windowType status requestedBy color");
resource("/workouts", "title date focus status notes position");
resource("/workouts/:id/blocks", "kind name durationMin completed notes", "kind name durationMin position completed notes");
resource("/life-events", "title date approximateDate category description mediaUrls");
resource("/voice-memos", "title objectPath durationSeconds recordedAt", "title", "PATCH");
resource("/memory-collections", "name description coverUrl personId isInMemory", "name description coverUrl isInMemory", "PATCH");
resource("/memory-collections/:id/items", "mediaUrl vaultItemId type caption sortOrder", "caption sortOrder", "PATCH");
resource("/tasks", "title notes dueDate priority category", "title notes dueDate priority category isCompleted");
resource("/vault", "name category visibility content", "name category visibility content", "PATCH");
resource("/vault-contacts", "priority type name relationship email phone firmName notes", "priority type name relationship email phone firmName notes", "PATCH");
add("PUT", "/users/me", "name avatarUrl bio");
add("POST", "/messages", "title content audioUrl type unlockDate recipientName passcode");
add("POST", "/messages/:id/unlock", "passcode");
add("POST", "/habits/:id/checkin", "status note");
add("PATCH", "/habits/:id/checkin", "status");
add("POST", "/intentions/celebrate", "");
add("POST", "/legacy-letters/:id/seal", "");
add("POST", "/legacy-letters/:id/unseal", "");
add("PUT", "/story-answers/:chapterId/:promptId", "textAnswer audioUrl");
add("POST", "/feedback", "type title details appArea");
add("PATCH", "/feedback/:id", "status adminNote"); // requireOwner on route
add("PATCH", "/people/:id/circle-link", "linkedUserId isCircle"); // requireOwner
add("POST", "/pulse/posts", "content mediaUrl type isPersistent");
add("POST", "/pulse/blocks/:userId", "");
add("POST", "/pulse/posts/:id/report", "reason");
add("PUT", "/pulse/posts/:id/react", "type");
add("PUT", "/workouts/:id/blocks/reorder", "blockIds");
add("POST", "/memory-collections/:id/items/reorder", "orderedIds");
add("POST", "/community/:id/respond", "status");
add("POST", "/anthropic/conversations", "title");
add("POST", "/anthropic/conversations/:id/messages", "content");
add("POST", "/anthropic/affirmations/generate", "");
add("POST", "/vault/family/invite", "");
add("PUT", "/vault/family/sharing/:userId", "enabled");
add("POST", "/vault/family/invite/:token/accept", "");
add("POST", "/admin/purge-cache", "");
add("POST", "/storage/uploads/request-url", "name size contentType purpose feature");
add("POST", "/circles", "name");
add("POST", "/circles/:id/invites", "");
add("POST", "/circles/invites/accept", "token");
add("POST", "/circles/:id/leave", "");
add("PUT", "/ai/settings", "enabled consent");
add("POST", "/media/access", "resource id index");
add("POST", "/storage/uploads/cleanup", "objectPath");
export const inputPolicies: readonly Policy[] = policies;

export function isRealDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
const dayKeys = new Set(["date", "startDate", "endDate", "birthDate", "deathDate", "birthday", "lostDate", "anniversary", "dueDate", "targetDate", "triggerDate", "from", "to", "start", "end"]);
const longKeys = new Set(["content", "textAnswer", "reflection"]);
const shortKeys = new Set(["description", "notes", "note", "bio", "details", "adminNote", "caption", "item1", "item2", "item3", "affirmation", "promptText", "text"]);
const routeLimits: Record<string, Record<string, number>> = {
  intentions: { text: 2000 },
  habits: { name: 200, description: 2000 },
  goals: { title: 200, description: 2000 },
  events: { title: 200, description: 2000 },
  gratitude: { item1: 2000, item2: 2000, item3: 2000, reflection: 20000 },
  journal: { content: 20000, affirmation: 2000, promptText: 2000 },
  affirmations: { text: 2000 },
  people: { name: 200, bio: 2000, note: 2000, anniversaryLabel: 200, photoUrl: 2048, title: 200, description: 2000 },
  "family-members": { notes: 5000, birthplace: 300, affiliation: 500, title: 300 },
  feedback: { details: 5000, adminNote: 5000, appArea: 100 },
  "story-answers": { textAnswer: 10000 },
  "legacy-letters": { title: 200, content: 20000, promptText: 2000 },
  community: { title: 200, description: 2000 },
  workouts: { title: 200, name: 200, notes: 2000 },
  "life-events": { title: 200, description: 2000 },
  "voice-memos": { title: 200, objectPath: 2048 },
  "memory-collections": { name: 200, description: 2000, caption: 2000, mediaUrl: 2048, coverUrl: 2048 },
  tasks: { title: 200, notes: 2000 },
  vault: { name: 200, content: 20000 },
  "vault-contacts": { name: 200, notes: 2000 },
  users: { name: 200, bio: 2000, avatarUrl: 2048 },
  pulse: { content: 280, reason: 2000 },
  anthropic: { content: 4000 },
  storage: { name: 200, objectPath: 2048 },
};
export function isTimelineDate(value: unknown): boolean {
  if (typeof value !== "string" || !/^(?!0000)\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value)) return false;
  return isRealDate(value.length === 4 ? `${value}-01-01` : value.length === 7 ? `${value}-01` : value);
}

function validate(value: unknown, key: string, path: string, query = false): void {
  if (value === null || value === undefined) return;
  if (key === "customReminders") return; // Validated by its dedicated MM-DD schema below.
  if (key === "mediaUrls") return; // New entries validated by writeGuards; stored entries pass unchanged.
  if (dayKeys.has(key) && !(key === "date" && /^\/life-events(?:\/|$)/.test(path) ? isTimelineDate(value) : isRealDate(value))) throw new HttpError(400, `${key} must be a real calendar date`);
  if (["caption", "title", "name", "content", "textAnswer"].includes(key) && typeof value !== "string") throw new HttpError(400, `${key} must be text`);
  if (Array.isArray(value)) {
    if (value.length > 1000) throw new HttpError(400, `${key} contains too many items`);
    for (const item of value) validate(item, key, path, query);
    return;
  }
  if (typeof value === "object") {
    for (const [k, v] of Object.entries(value)) validate(v, k, path, query);
    return;
  }
  if (key === "unlockDate" && isRealDate(value)) return;
  if (["unlockDate", "recordedAt"].includes(key) || (["startTime", "endTime"].includes(key) && /^\/(?:events|community)(?:\/|$)/.test(path))) {
    if (typeof value !== "string" || !isRealDate(value.slice(0, 10)) || !Number.isFinite(Date.parse(value))) throw new HttpError(400, `${key} must be a valid date/time`);
  }
  if (typeof value === "number" && (!Number.isFinite(value) || Math.abs(value) > 2147483647)) throw new HttpError(400, `${key} is out of range`);
  if (typeof value === "number" && key !== "durationSeconds" && !Number.isInteger(value)) throw new HttpError(400, `${key} must be an integer`);
  if (typeof value === "string") {
    const max = routeLimits[path.split("/")[1]]?.[key] ?? (/Url$|Path$/.test(key) ? 2048 : (path.includes("/anthropic/") && key === "content") ? 4000 :
      longKeys.has(key) ? 20000 : shortKeys.has(key) ? 2000 : 200);
    if (value.length > max) throw new HttpError(400, `${key} must be at most ${max} characters`);
    if (query && ["year", "month"].includes(key) && !/^\d{1,4}$/.test(value)) throw new HttpError(400, `Invalid ${key}`);
    if (query && key === "year" && (Number(value) < 1 || Number(value) > 9999)) throw new HttpError(400, "Invalid year");
    if (query && key === "month" && (Number(value) < 1 || Number(value) > 12)) throw new HttpError(400, "Invalid month");
  }
}

const remindersSchema = z.array(z.object({
  date: z.string().regex(/^\d{2}-\d{2}$/).refine(v => isRealDate(`2000-${v}`), "Invalid reminder date"),
  label: z.string().trim().min(1).max(200),
}).strip()).max(50).nullable();

export function sanitizeInput(method: string, path: string, body: unknown, previous?: Record<string, unknown>): unknown {
  if (!["POST", "PUT", "PATCH"].includes(method) || /^\/vault\/[^/]+\/upload\/?$/.test(path)) return body;
  if (body !== undefined && (body === null || typeof body !== "object" || Array.isArray(body))) throw new HttpError(400, "Expected an object");
  const matches = policies.filter(p => p.method === method &&
    new RegExp(`^${p.path.replace(/:[^/]+/g, "[^/]+")}/?$`).test(path));
  // Prefer literal actions such as /reorder over /:blockId.
  const policy = matches.sort((a, b) => a.path.split(":").length - b.path.split(":").length)[0];
  if (!policy) return {}; // Newly added writes must explicitly opt in.
  const raw = (body ?? {}) as Record<string, unknown>;
  const safe = Object.fromEntries(policy.fields.filter(k => Object.hasOwn(raw, k)).map(k => [k, raw[k]]));
  if (path.startsWith("/life-events") && Array.isArray(safe.mediaUrls)) safe.mediaUrls = safe.mediaUrls.map(value => {
    if (!value || typeof value !== "object") return value;
    const { accessUrl: _presentationOnly, ...attachment } = value;
    return attachment;
  });
  // Omit identical stored fields BEFORE limits and route schemas run. This is
  // both a legacy-data exemption and a guarantee not to re-claim unchanged media.
  if (previous && ["PUT", "PATCH"].includes(method)) for (const key of Object.keys(safe)) {
    const stored = previous[key] instanceof Date ? (previous[key] as Date).toISOString() : previous[key];
    if (isDeepStrictEqual(safe[key], stored)) delete safe[key];
  }
  validate(safe, "", path);
  if ("customReminders" in safe) {
    const parsed = remindersSchema.safeParse(safe.customReminders);
    if (!parsed.success) throw new HttpError(400, "customReminders must contain valid MM-DD dates and labels");
    safe.customReminders = parsed.data;
  }
  return safe;
}

export const inputPolicy: RequestHandler = async (req, res, next) => {
  try {
    validate(req.query, "", req.path, true);
    for (const segment of req.path.split("/")) {
      if (segment.length > 200) throw new HttpError(400, "Path parameter is too long");
      if (/^\d+$/.test(segment) && Number(segment) > 2147483647) throw new HttpError(400, "Path parameter is out of range");
    }
    const previous = ["PUT", "PATCH"].includes(req.method) ? await editableRecord(req.path, getUserId(req)) : undefined;
    res.locals.previousRow = previous;
    req.body = sanitizeInput(req.method, req.path, req.body, previous);
    next();
  } catch (err) { next(err); }
};
