// Unit tests for the assistant API's input checking. Run with: npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import { InputError, toSchema, validate } from "../lib/agent-validate.ts";

const fields = {
  name: { type: "text", description: "Name", required: true, maxLength: 10 },
  price: { type: "num", description: "Price", min: 0 },
  count: { type: "int", description: "Count", min: 1, max: 5 },
  day: { type: "date", description: "Day" },
  at: { type: "time", description: "Time" },
  on: { type: "bool", description: "Flag" },
  link: { type: "url", description: "Link" },
  ref: { type: "uuid", description: "Ref" },
  list: { type: "enum", description: "List", values: ["a", "b"], notNull: true },
  tags: { type: "tags", description: "Tags" },
  links: { type: "links", description: "Links" },
  color: { type: "color", description: "Colour" },
};
const bad = (args, pattern) => assert.throws(() => validate(fields, args), (e) => e instanceof InputError && pattern.test(e.message), JSON.stringify(args));

test("accepts and cleans good input", () => {
  const out = validate(fields, { name: "  Lens ", price: "$1,299.50", count: 2, day: "2026-02-28", at: "09:30:00", on: false, link: "https://example.com/x", ref: "DA332464-B423-43E8-BCFF-496ADADF46D9", list: "a", tags: ["Film", "film", " Doc "], links: [{ label: "Shop", url: "https://example.com" }, "https://example.org"], color: "#FFC801" });
  assert.deepEqual(out, { name: "Lens", price: 1299.5, count: 2, day: "2026-02-28", at: "09:30", on: false, link: "https://example.com/x", ref: "da332464-b423-43e8-bcff-496adadf46d9", list: "a", tags: ["film", "doc"], links: [{ label: "Shop", url: "https://example.com" }, { label: "", url: "https://example.org" }], color: "#ffc801" });
});
test("returns only the fields that were sent", () => assert.deepEqual(validate(fields, { name: "x" }), { name: "x" }));
test("null or empty clears an optional field", () => assert.deepEqual(validate(fields, { name: "x", price: null, day: "", tags: null }), { name: "x", price: null, day: null, tags: [] }));
test("missing required field", () => bad({}, /Missing "name"/));
test("required field can't be blank", () => bad({ name: "  " }, /Missing "name"/));
test("not-null field can't be cleared", () => bad({ name: "x", list: null }, /"list" can't be empty/));
test("unknown fields are refused", () => bad({ name: "x", nmae: "y", role: "admin" }, /Unknown fields: nmae, role/));
test("arguments must be an object", () => { for (const v of [null, [], "x", 3]) assert.throws(() => validate(fields, v), InputError); });
test("text too long", () => bad({ name: "x".repeat(11) }, /too long/));
test("numbers", () => { bad({ name: "x", price: "abc" }, /must be a number/); bad({ name: "x", price: -1 }, /at least 0/); bad({ name: "x", count: 1.5 }, /whole number/); bad({ name: "x", count: 9 }, /at most 5/); bad({ name: "x", price: Infinity }, /must be a number/); });
test("dates must be real", () => { bad({ name: "x", day: "2026-02-30" }, /real date/); bad({ name: "x", day: "02/03/2026" }, /YYYY-MM-DD/); bad({ name: "x", day: 20260203 }, /YYYY-MM-DD/); });
test("times", () => { bad({ name: "x", at: "25:00" }, /HH:MM/); bad({ name: "x", at: "9am" }, /HH:MM/); });
test("booleans are not guessed from text", () => bad({ name: "x", on: "true" }, /true or false/));
test("urls must be http(s)", () => { bad({ name: "x", link: "javascript:alert(1)" }, /web address/); bad({ name: "x", link: "example.com" }, /web address/); bad({ name: "x", links: [{ url: "ftp://x" }] }, /entry 1/); });
test("ids must be uuids", () => bad({ name: "x", ref: "1; drop table gear" }, /must be an id/));
test("enums", () => bad({ name: "x", list: "c" }, /one of: a, b/));
test("colours", () => bad({ name: "x", color: "red" }, /#rrggbb/));
test("schema lists every field and the required ones", () => {
  const s = toSchema(fields);
  assert.deepEqual(Object.keys(s.properties), Object.keys(fields));
  assert.deepEqual(s.required, ["name"]);
  assert.deepEqual(s.properties.list.enum, ["a", "b"]);
  assert.equal(s.properties.price.type, "number");
  assert.equal(toSchema({}).required, undefined);
});
