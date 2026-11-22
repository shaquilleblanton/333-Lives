import type { RequestHandler } from "express";
import { z } from "zod/v4";
import { HttpError } from "../lib/params";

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
resource("/gratitude", "date item1 item2 item3 reflection");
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
resource("/memory-collections/:id/items", "mediaUrl type caption sortOrder", "caption sortOrder", "PATCH");
resource("/tasks", "title notes dueDate priority category", "title notes dueDate priority category isCompleted");
resource("/vault", "name category visibility content", "name category visibility content", "PATCH");
resource("/vault-contacts", "priority type name relationship email phone firmName notes", "priority type name relationship email phone firmName notes", "PATCH");
add("PUT", "/users/me", "name avatarUrl bio");
add("POST", "/messages", "title content audioUrl type unlockDate recipientName passcode");
add("POST", "/messages/:id/unlock", "passcode");
add("POST", "/habits/:id/checkin", "status note");
add("POST", "/intentions/celebrate", "");
add("POST", "/legacy-letters/:id/seal", "");
add("POST", "/legacy-letters/:id/unseal", "");
add("PUT", "/story-answers/:chapterId/:promptId", "textAnswer audioUrl");
add("POST", "/feedback", "type title details appArea");
add("PATCH", "/feedback/:id", "status adminNote"); // requireOwner on route
add("PATCH", "/people/:id/circle-link", "linkedUserId isCircle"); // requireOwner
add("POST", "/pulse/posts", "content mediaUrl type isPersistent");
add("PUT", "/pulse/posts/:id/react", "type");
add("PUT", "/workouts/:id/blocks/reorder", "blockIds");
add("POST", "/memory-collections/:id/items/reorder", "orderedIds");
add("POST", "/community/:id/respond", "status");
add("POST", "/anthropic/conversations", "title");
add("POST", "/anthropic/conversations/:id/messages", "content");
add("POST", "/anthropic/affirmations/generate", "");
add("POST", "/vault/family/invite", "");
add("POST", "/vault/family/invite/:token/accept", "");
add("POST", "/admin/purge-cache", "");
add("POST", "/storage/uploads/request-url", "name size contentType purpose");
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

function validate(value: unknown, key: string, path: string, query = false): void {
  if (value === null || value === undefined) return;
  if (key === "customReminders") return; // Validated by its dedicated MM-DD schema below.
  if (dayKeys.has(key) && !isRealDate(value)) throw new HttpError(400, `${key} must be a real YYYY-MM-DD date`);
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
  if (["unlockDate", "recordedAt"].includes(key) || (["startTime", "endTime"].includes(key) && /^\/events(?:\/|$)/.test(path))) {
    if (typeof value !== "string" || !isRealDate(value.slice(0, 10)) || !Number.isFinite(Date.parse(value))) throw new HttpError(400, `${key} must be a valid date/time`);
  }
  if (typeof value === "number" && (!Number.isFinite(value) || Math.abs(value) > 2147483647)) throw new HttpError(400, `${key} is out of range`);
  if (typeof value === "number" && key !== "durationSeconds" && !Number.isInteger(value)) throw new HttpError(400, `${key} must be an integer`);
  if (typeof value === "string") {
    const max = /Url$|Path$/.test(key) ? 2048 : (path.includes("/anthropic/") && key === "content") ? 4000 :
      longKeys.has(key) ? 20000 : shortKeys.has(key) ? 2000 : 200;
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

export function sanitizeInput(method: string, path: string, body: unknown): unknown {
  if (!["POST", "PUT", "PATCH"].includes(method) || /^\/vault\/[^/]+\/upload\/?$/.test(path)) return body;
  if (body !== undefined && (body === null || typeof body !== "object" || Array.isArray(body))) throw new HttpError(400, "Expected an object");
  const matches = policies.filter(p => p.method === method &&
    new RegExp(`^${p.path.replace(/:[^/]+/g, "[^/]+")}/?$`).test(path));
  // Prefer literal actions such as /reorder over /:blockId.
  const policy = matches.sort((a, b) => a.path.split(":").length - b.path.split(":").length)[0];
  if (!policy) return {}; // Newly added writes must explicitly opt in.
  const raw = (body ?? {}) as Record<string, unknown>;
  const safe = Object.fromEntries(policy.fields.filter(k => Object.hasOwn(raw, k)).map(k => [k, raw[k]]));
  validate(safe, "", path);
  if ("customReminders" in safe) {
    const parsed = remindersSchema.safeParse(safe.customReminders);
    if (!parsed.success) throw new HttpError(400, "customReminders must contain valid MM-DD dates and labels");
    safe.customReminders = parsed.data;
  }
  return safe;
}

export const inputPolicy: RequestHandler = (req, _res, next) => {
  try {
    validate(req.query, "", req.path, true);
    for (const segment of req.path.split("/")) {
      if (segment.length > 200) throw new HttpError(400, "Path parameter is too long");
      if (/^\d+$/.test(segment) && Number(segment) > 2147483647) throw new HttpError(400, "Path parameter is out of range");
    }
    req.body = sanitizeInput(req.method, req.path, req.body);
    next();
  } catch (err) { next(err); }
};
