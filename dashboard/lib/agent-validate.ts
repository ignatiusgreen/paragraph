// Input checking for the assistant API. No imports on purpose: this file is also loaded directly by the tests.

export type FieldType = "text" | "num" | "int" | "date" | "time" | "bool" | "url" | "uuid" | "enum" | "tags" | "links" | "color" | "list";
export type Field = {
  type: FieldType;
  description: string;
  required?: boolean;
  /** Allowed values, for type "enum". */
  values?: readonly string[];
  min?: number;
  max?: number;
  /** Longest text accepted (default 20,000 characters). */
  maxLength?: number;
  /** A required column: it can be changed but never cleared. */
  notNull?: boolean;
};
export type Fields = Record<string, Field>;

/** A problem with what the caller sent. The message is safe to show them. */
export class InputError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export const isDate = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !isNaN(+d) && d.toISOString().slice(0, 10) === v;
};
const isHttpUrl = (v: unknown): v is string => {
  if (typeof v !== "string" || v.length > 2000) return false;
  try { return /^https?:$/.test(new URL(v).protocol); } catch { return false; }
};

function one(name: string, f: Field, v: unknown): unknown {
  const bad = (what: string) => new InputError(`"${name}" ${what}`);
  switch (f.type) {
    case "text": {
      if (typeof v !== "string" && typeof v !== "number") throw bad("must be text");
      const s = String(v).trim();
      if (s.length > (f.maxLength ?? 20000)) throw bad(`is too long (limit ${f.maxLength ?? 20000} characters)`);
      return s;
    }
    case "num": case "int": {
      const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(/[$,\s]/g, "")) : NaN;
      if (!Number.isFinite(n)) throw bad("must be a number");
      if (f.type === "int" && !Number.isInteger(n)) throw bad("must be a whole number");
      if (f.min !== undefined && n < f.min) throw bad(`must be at least ${f.min}`);
      if (f.max !== undefined && n > f.max) throw bad(`must be at most ${f.max}`);
      return n;
    }
    case "date":
      if (!isDate(v)) throw bad("must be a real date written as YYYY-MM-DD");
      return v;
    case "time": {
      const m = typeof v === "string" ? v.match(/^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/) : null;
      if (!m) throw bad("must be a 24-hour time written as HH:MM");
      return `${m[1]}:${m[2]}`;
    }
    case "bool":
      if (typeof v !== "boolean") throw bad("must be true or false");
      return v;
    case "url":
      if (!isHttpUrl(v)) throw bad("must be a full web address starting with http:// or https://");
      return v;
    case "uuid":
      if (!isUuid(v)) throw bad("must be an id as returned by the list tools");
      return v.toLowerCase();
    case "enum":
      if (typeof v !== "string" || !f.values?.includes(v)) throw bad(`must be one of: ${f.values?.join(", ")}`);
      return v;
    case "color":
      if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) throw bad("must be a colour written as #rrggbb");
      return v.toLowerCase();
    case "tags": {
      if (!Array.isArray(v) || v.some((t) => typeof t !== "string")) throw bad("must be a list of words");
      if (v.length > 30) throw bad("has too many entries (limit 30)");
      return [...new Set(v.map((t) => String(t).trim().toLowerCase()).filter(Boolean))];
    }
    case "list":
      if (!Array.isArray(v)) throw bad("must be a list");
      if (v.length > (f.max ?? 100)) throw bad(`has too many entries (limit ${f.max ?? 100})`);
      return v;
    case "links": {
      if (!Array.isArray(v)) throw bad("must be a list of { label, url }");
      if (v.length > 30) throw bad("has too many entries (limit 30)");
      return v.map((l, i) => {
        const url = typeof l === "string" ? l : l?.url;
        if (!isHttpUrl(url)) throw bad(`entry ${i + 1} needs a "url" starting with http:// or https://`);
        return { label: typeof l === "object" && l?.label != null ? String(l.label).slice(0, 200) : "", url };
      });
    }
  }
}

/**
 * Check the caller's arguments against a tool's fields. Returns only the fields that were sent, cleaned.
 * Unknown fields are refused rather than ignored, so a typo doesn't pass silently. Sending null (or "")
 * for an optional field clears it.
 */
export function validate(fields: Fields, args: unknown): Record<string, any> {
  if (args === null || typeof args !== "object" || Array.isArray(args)) throw new InputError("Send the inputs as a JSON object.");
  const a = args as Record<string, unknown>;
  const unknown = Object.keys(a).filter((k) => !(k in fields));
  if (unknown.length) throw new InputError(`Unknown field${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}. Allowed: ${Object.keys(fields).join(", ") || "none"}.`);
  const out: Record<string, unknown> = {};
  for (const [name, f] of Object.entries(fields)) {
    const v = a[name];
    const empty = v === undefined || v === null || (typeof v === "string" && v.trim() === "");
    if (empty) {
      if (f.required) throw new InputError(`Missing "${name}".`);
      if (v !== undefined) {
        if (f.notNull) throw new InputError(`"${name}" can't be empty.`);
        out[name] = f.type === "tags" || f.type === "links" || f.type === "list" ? [] : null;
      }
      continue;
    }
    out[name] = one(name, f, v);
  }
  return out;
}

/** The JSON Schema advertised for a tool, generated from the same fields that are enforced. */
export function toSchema(fields: Fields) {
  const properties: Record<string, unknown> = {};
  for (const [name, f] of Object.entries(fields)) {
    const d = f.description;
    properties[name] =
      f.type === "num" ? { type: "number", description: d, ...(f.min !== undefined ? { minimum: f.min } : {}), ...(f.max !== undefined ? { maximum: f.max } : {}) }
      : f.type === "int" ? { type: "integer", description: d, ...(f.min !== undefined ? { minimum: f.min } : {}), ...(f.max !== undefined ? { maximum: f.max } : {}) }
      : f.type === "bool" ? { type: "boolean", description: d }
      : f.type === "enum" ? { type: "string", enum: [...(f.values ?? [])], description: d }
      : f.type === "tags" ? { type: "array", items: { type: "string" }, description: d }
      : f.type === "links" ? { type: "array", description: d, items: { type: "object", properties: { label: { type: "string" }, url: { type: "string" } }, required: ["url"] } }
      : f.type === "list" ? { type: "array", description: d }
      : f.type === "date" ? { type: "string", description: d.includes("YYYY-MM-DD") ? d : `${d}. YYYY-MM-DD` }
      : f.type === "time" ? { type: "string", description: d.includes("HH:MM") ? d : `${d}. 24-hour HH:MM` }
      : { type: "string", description: d };
  }
  const required = Object.entries(fields).filter(([, f]) => f.required).map(([k]) => k);
  return { type: "object" as const, properties, ...(required.length ? { required } : {}) };
}
