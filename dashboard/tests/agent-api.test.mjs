// End-to-end tests for the assistant API (REST and MCP). They create, change and delete real rows, so they
// only run against a local test copy unless ALLOW_REMOTE=1 is set.
//   AGENT_BASE=http://localhost:3000 AGENT_TOKEN=<token> npm run test:api
import test from "node:test";
import assert from "node:assert/strict";

const BASE = (process.env.AGENT_BASE ?? "http://localhost:3000").replace(/\/$/, "");
const TOKEN = process.env.AGENT_TOKEN ?? "";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(BASE) && process.env.ALLOW_REMOTE !== "1") throw new Error("Refusing to run write tests against a non-local dashboard. Set ALLOW_REMOTE=1 to override.");
if (!TOKEN) throw new Error("Set AGENT_TOKEN to a dashboard access token.");

const auth = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };
async function raw(name, args, headers = auth) {
  const res = await fetch(`${BASE}/api/agent/${name}`, { method: "POST", headers, body: args === undefined ? undefined : typeof args === "string" ? args : JSON.stringify(args) });
  return { status: res.status, body: await res.json() };
}
/** Call a tool that should succeed. */
async function call(name, args = {}) {
  const r = await raw(name, args);
  assert.equal(r.status, 200, `${name} → ${r.status}: ${r.body.error}`);
  return r.body.result;
}
/** Call a tool that should be refused, and return the message. */
async function refused(name, args, pattern, status = 400) {
  const r = await raw(name, args);
  assert.equal(r.status, status, `${name} should be refused, got ${r.status}: ${JSON.stringify(r.body).slice(0, 200)}`);
  assert.match(r.body.error, pattern);
  return r.body.error;
}
/** Deleting needs confirmation: the first call changes nothing and says what would go. */
async function remove(name, id, listName, listArgs = {}) {
  const first = await call(name, { id });
  assert.equal(first.deleted, false);
  assert.equal(first.needs_confirmation, true);
  assert.equal(first.would_delete.id, id);
  assert.match(first.message, /confirm: true/);
  if (listName) assert.ok((await call(listName, listArgs)).some((x) => x.id === id), `${name} without confirm must not delete`);
  const notTrue = await raw(name, { id, confirm: "yes" });
  assert.equal(notTrue.status, 400, "confirm must be the boolean true");
  assert.deepEqual(await call(name, { id, confirm: true }), { deleted: true, id });
  if (listName) assert.ok(!(await call(listName, listArgs)).some((x) => x.id === id), `${name} with confirm must delete`);
  await refused(name, { id, confirm: true }, /No .* has the id/);
}
const mcp = async (body, headers = auth) => {
  const res = await fetch(`${BASE}/api/mcp`, { method: "POST", headers, body: JSON.stringify(body) });
  return { status: res.status, body: res.status === 202 ? null : await res.json() };
};
const NOBODY = "00000000-0000-4000-8000-000000000000";
const tag = `apitest-${Date.now().toString(36)}`;

// ---------------- Access ----------------
test("no token, a wrong token and a malformed header are all refused, on every route", async () => {
  for (const headers of [{}, { authorization: "Bearer pgf_not-a-real-token" }, { authorization: TOKEN }, { authorization: "Basic " + Buffer.from(`x:${TOKEN}`).toString("base64") }]) {
    const h = { "content-type": "application/json", ...headers };
    assert.equal((await fetch(`${BASE}/api/agent`, { headers: h })).status, 401);
    for (const tool of ["get_summary", "list_gear", "add_gear", "delete_gear", "update_settings", "get_finance_summary", "list_bizdev_links", "add_bizdev_link", "update_bizdev_link"]) {
      const r = await raw(tool, { name: "x", list: "buy" }, h);
      assert.equal(r.status, 401, tool);
      assert.deepEqual(Object.keys(r.body), ["error"]);
    }
    const m = await mcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, h);
    assert.equal(m.status, 401);
    assert.equal(m.body.result, undefined);
    const w = await mcp({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "add_bizdev_link", arguments: { url: "https://example.com/sneaky" } } }, h);
    assert.equal(w.status, 401);
    assert.equal(w.body.result, undefined);
  }
  assert.equal((await fetch(`${BASE}/api/agent?token=wrong`)).status, 401);
});
test("unauthorized writes change nothing", async () => {
  const before = (await call("list_gear")).length;
  await raw("add_gear", { name: `${tag} sneaky`, list: "buy" }, { "content-type": "application/json" });
  assert.equal((await call("list_gear")).length, before);
  const links = (await call("list_bizdev_links")).links;
  await raw("add_bizdev_link", { url: `https://example.com/${tag}-sneaky` }, { "content-type": "application/json", authorization: "Bearer pgf_not-a-real-token" });
  await mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_bizdev_link", arguments: { url: links[0]?.url ?? "https://example.com", label: "hijacked" } } }, { "content-type": "application/json" });
  assert.deepEqual((await call("list_bizdev_links")).links, links);
});

// ---------------- Discoverability ----------------
let tools;
test("the tool list advertises every operation with a schema and instructions", async () => {
  const res = await fetch(`${BASE}/api/agent`, { headers: auth });
  const body = await res.json();
  tools = body.tools;
  assert.match(body.instructions, /confirm: true/);
  assert.match(body.instructions, /purchase list/);
  const names = tools.map((t) => t.name);
  assert.equal(new Set(names).size, names.length, "tool names are unique");
  for (const t of tools) { assert.ok(t.description.length > 10, t.name); assert.equal(t.input.type, "object", t.name); }
  // the tools that existed before must still be there, under the same names
  for (const n of ["get_summary", "list_todos", "add_todo", "update_todo", "delete_todo", "list_events", "add_event", "update_event", "delete_event", "list_projects", "update_project_stage", "add_note", "list_notes", "list_industry_events", "save_industry_event"]) assert.ok(names.includes(n), `existing tool ${n}`);
  for (const n of ["list_gear", "add_gear", "update_gear", "mark_gear_purchased", "delete_gear", "add_project", "update_project", "get_project", "delete_project", "list_timeline", "add_timeline_item", "update_note", "delete_note",
    "list_leads", "add_lead", "list_clients", "list_contacts", "import_contacts", "list_gifts", "record_metric", "get_finance_summary", "list_overhead", "list_pins", "delete_industry_event", "get_settings", "update_settings",
    "set_page_appearance", "set_dashboard_layout", "list_bizdev_links", "add_bizdev_link", "update_bizdev_link", "list_project_files", "delete_project_file", "move_lead_to_not_yet_invoiced", "list_expected_payments", "list_mood_items", "add_mood_link", "move_mood_item", "delete_mood_item", "sync_calendar", "sync_notebook", "sync_quickbooks"]) assert.ok(names.includes(n), `new tool ${n}`);
  for (const t of tools.filter((t) => t.name.startsWith("delete_"))) assert.ok(t.input.properties.confirm, `${t.name} asks for confirmation`);
  const gear = tools.find((t) => t.name === "add_gear").input;
  assert.deepEqual(gear.required, ["list", "name"]);
  for (const k of ["buy_url", "est_cost", "priority", "notes"]) assert.ok(gear.properties[k], `add_gear has ${k}`);
  // nothing that would widen access
  assert.ok(!names.some((n) => /token|secret|integration|disconnect|member|password/i.test(n)));
});
test("MCP: initialize, list and call work and match REST", async () => {
  const init = await mcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal(init.status, 200);
  assert.match(init.body.result.instructions, /needs_confirmation/);
  const list = await mcp({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(list.body.result.tools.map((t) => t.name), tools.map((t) => t.name));
  assert.ok(list.body.result.tools.every((t) => t.inputSchema?.type === "object"));
  const ok = await mcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_summary", arguments: {} } });
  assert.ok(JSON.parse(ok.body.result.content[0].text).today);
  const err = await mcp({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "add_gear", arguments: { name: "x", list: "wishlist" } } });
  assert.equal(err.body.result.isError, true);
  assert.match(err.body.result.content[0].text, /one of: inventory, sell, buy/);
  assert.equal((await mcp({ jsonrpc: "2.0", id: 5, method: "nope" })).body.error.code, -32601);
  assert.equal((await mcp({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
});

// ---------------- Bad input ----------------
test("bad input gets a clear error and saves nothing", async () => {
  await refused("no_such_tool", {}, /Unknown tool/, 404);
  await refused("add_gear", "{not json", /isn't valid JSON/);
  await refused("add_gear", { list: "buy" }, /Missing "name"/);
  await refused("add_gear", { name: "x", list: "buy", price: 10 }, /Unknown field: price\. Allowed: .*est_cost/);
  await refused("add_gear", { name: "x", list: "buy", est_cost: "lots" }, /"est_cost" must be a number/);
  await refused("add_gear", { name: "x", list: "buy", est_cost: -5 }, /at least 0/);
  await refused("add_gear", { name: "x", list: "buy", buy_url: "javascript:alert(1)" }, /web address/);
  await refused("add_gear", { name: "x", list: "buy", priority: "urgent" }, /one of: high, medium, low/);
  await refused("update_gear", { id: "not-an-id", name: "x" }, /must be an id/);
  await refused("update_gear", { id: NOBODY, name: "x" }, /No gear item has the id/);
  await refused("update_gear", { id: NOBODY }, /No gear item|at least one field/);
  await refused("add_todo", { title: "x", due_date: "2026-13-40" }, /real date/);
  await refused("add_todo", { title: "x", project: `${tag}-no-such-project` }, /No project matches/);
  await refused("add_event", { title: "x", date: "2027-01-10", end_date: "2027-01-01" }, /end date is before/);
  await refused("add_project", { title: "x", kind: "feature" }, /one of: client, branded, documentary, narrative, architecture, venture/);
  await refused("add_project", { title: "x", kind: "narrative", stage: "delivered" }, /isn't a narrative stage/);
  await refused("update_settings", { timezone: "Mars/Olympus" }, /isn't a time zone/);
  await refused("update_settings", { qbo_snapshot: {} }, /Unknown field/);
  await refused("set_dashboard_layout", { layout: [{ id: "tokens", span: "s4" }] }, /isn't a widget/);
  assert.ok(!(await call("list_gear")).some((g) => g.name === "x"));
});

// ---------------- Existing operations still work ----------------
test("to-dos: add, list, update, complete, reopen, delete with confirmation", async () => {
  const t = await call("add_todo", { title: `${tag} todo`, due_date: "2027-03-01", due_time: "14:30", urgent: true, category: "operations", remind_minutes: 60 });
  assert.equal(t.source, "agent"); assert.equal(t.category, "operations"); assert.equal(t.urgent, true); assert.equal(String(t.due_time).slice(0, 5), "14:30");
  assert.ok((await call("list_todos", { urgent_only: true })).some((x) => x.id === t.id));
  assert.ok((await call("get_summary")).open_todos.some((x) => x.id === t.id));
  const u = await call("update_todo", { id: t.id, title: `${tag} todo renamed`, urgent: false, due_time: null });
  assert.equal(u.title, `${tag} todo renamed`); assert.equal(u.urgent, false); assert.equal(u.due_time, null); assert.equal(u.due_date, "2027-03-01", "untouched fields stay");
  const done = await call("update_todo", { id: t.id, done: true });
  assert.equal(done.done, true); assert.ok(done.done_at);
  assert.ok(!(await call("list_todos")).some((x) => x.id === t.id));
  assert.ok((await call("list_todos", { include_done: true })).some((x) => x.id === t.id));
  assert.equal((await call("update_todo", { id: t.id, done: false })).done_at, null);
  await refused("update_todo", { id: t.id, title: null }, /"title" can't be empty/);
  await refused("update_todo", { id: t.id }, /at least one field/);
  await remove("delete_todo", t.id, "list_todos", { include_done: true });
});
test("schedule: add, update, list, delete with confirmation", async () => {
  const e = await call("add_event", { title: `${tag} shoot`, date: "2027-04-02", end_date: "2027-04-03", start_time: "08:00", location: "Studio" });
  assert.ok((await call("list_events", { from: "2027-04-01", to: "2027-04-30" })).some((x) => x.id === e.id));
  const u = await call("update_event", { id: e.id, date: "2027-04-05", end_date: null, location: null });
  assert.equal(u.date, "2027-04-05"); assert.equal(u.end_date, null); assert.equal(u.location, null); assert.equal(u.title, `${tag} shoot`);
  await refused("update_event", { id: e.id, end_date: "2027-04-01" }, /end date is before/);
  await refused("update_event", { id: e.id }, /at least one field/);
  await remove("delete_event", e.id, "list_events", { from: "2027-04-01", to: "2027-04-30" });
});
test("industry events: save, update, delete", async () => {
  const e = await call("save_industry_event", { title: `${tag} deadline`, org: "Test Fest", kind: "deadline", date: "2027-05-01", url: "https://example.com/submit" });
  assert.equal((await call("save_industry_event", { id: e.id, date: "2027-05-08" })).date, "2027-05-08");
  await refused("save_industry_event", { org: "x" }, /Missing "title"/);
  await remove("delete_industry_event", e.id, "list_industry_events");
});

// ---------------- Projects, timeline, notebook ----------------
test("projects: create, read, edit, stage, timeline, linked to-do bar, notes, archive, delete", async () => {
  const client = await call("add_client", { name: `${tag} client`, email: "hello@example.com" });
  const p = await call("add_project", { title: `${tag} Project`, kind: "client", client_id: client.id, budget: "25,000", probability: 60, links: [{ label: "Brief", url: "https://example.com/brief" }], first_todo: `${tag} kickoff` });
  assert.equal(p.stage, "bidding", "starts in the first stage of its type"); assert.equal(Number(p.budget), 25000); assert.equal(p.first_todo.project_id, p.id);
  assert.ok((await call("list_projects", { kind: "client" })).some((x) => x.id === p.id));
  await refused("add_project", { title: "x", kind: "client", client_id: NOBODY }, /No client has the id/);
  const branded = await call("add_project", { title: `${tag} Branded one`, kind: "branded", notes: "https://example.com/ad (from an ad)" });
  assert.equal(branded.kind, "client", "Branded is stored as a client project"); assert.equal(branded.stage, "bidding"); assert.equal(branded.notes, "https://example.com/ad (from an ad)");
  assert.ok((await call("list_projects", { kind: "branded" })).some((x) => x.id === branded.id));
  assert.ok((await call("get_settings")) && true);
  await call("delete_project", { id: branded.id, confirm: true });
  const venture = await call("add_project", { title: `${tag} Venture`, kind: "venture" });
  assert.equal(venture.kind, "venture"); assert.equal(venture.stage, "ideation");
  assert.equal((await call("update_project", { id: venture.id, stage: "launch" })).stage, "launch");
  await refused("update_project", { id: venture.id, stage: "bidding" }, /venture stages: ideation, research, build, test, refine, launch/);
  assert.ok((await call("list_projects", { kind: "venture" })).some((x) => x.id === venture.id));
  await call("delete_project", { id: venture.id, confirm: true });
  const arch = await call("add_project", { title: `${tag} Arch`, kind: "architecture" });
  assert.equal(arch.kind, "architecture"); assert.equal(arch.stage, "research");
  assert.equal((await call("update_project", { id: arch.id, stage: "construction" })).stage, "construction");
  await refused("update_project", { id: arch.id, stage: "in_production" }, /architecture stages: research, design, bidding, construction, finishes/);
  await refused("update_project", { id: arch.id, kind: "branded" }, /Send a new `stage`/);
  assert.equal((await call("update_project", { id: arch.id, kind: "branded", stage: "bidding" })).kind, "client");
  await call("delete_project", { id: arch.id, confirm: true });

  const edited = await call("update_project", { id: p.id, logline: "A test brief", stage: "in_production", hard_costs: 4000, expected_on: "2027-06-01" });
  assert.equal(edited.stage, "in_production"); assert.equal(edited.logline, "A test brief"); assert.equal(Number(edited.budget), 25000);
  await refused("update_project", { id: p.id, stage: "writing" }, /isn't a client stage/);
  await refused("update_project", { id: p.id, kind: "narrative" }, /Send a new `stage`/);
  assert.equal((await call("update_project_stage", { id: p.id, stage: "post_production" })).stage, "post_production");
  await refused("update_project_stage", { id: p.id, stage: "nope" }, /isn't a client stage/);

  // timeline
  const task = await call("add_timeline_item", { project_id: p.id, title: "Edit", group_name: "Post", start_date: "2027-02-01", end_date: "2027-02-20" });
  const mile = await call("add_timeline_item", { project: `${tag} Project`, kind: "milestone", title: "Picture lock", start_date: "2027-02-21", end_date: "2027-03-01" });
  assert.equal(mile.end_date, null, "a milestone is a single date");
  assert.equal((await call("update_timeline_item", { id: task.id, end_date: "2027-02-25" })).end_date, "2027-02-25");
  await refused("update_timeline_item", { id: task.id, start_date: "2027-03-01" }, /end date is before/);
  await refused("add_timeline_item", { title: "x", start_date: "2027-01-01" }, /whose timeline/);
  await refused("add_timeline_item", { project_id: p.id, scope: "ops", title: "x", start_date: "2027-01-01" }, /not both/);
  const ops = await call("add_timeline_item", { scope: "ops", title: `${tag} renew insurance`, start_date: "2027-01-05" });
  assert.ok((await call("list_timeline", { scope: "ops" })).some((x) => x.id === ops.id));
  await remove("delete_timeline_item", ops.id, "list_timeline", { scope: "ops" });

  // a to-do placed on the project's Gantt chart
  const todo = await call("add_todo", { title: `${tag} colour pass`, project_id: p.id, due_date: "2027-02-10", on_timeline: true, timeline_start: "2027-02-05", timeline_phase: "Post" });
  assert.equal(todo.timeline_item.project_id, p.id); assert.equal(todo.timeline_item.start_date, "2027-02-05"); assert.equal(todo.timeline_item.end_date, "2027-02-10");
  assert.equal((await call("update_todo", { id: todo.id, on_timeline: false })).timeline_item, null);
  await refused("add_todo", { title: "x", project_id: p.id, category: "personal" }, /not both/);
  const moved = await call("update_todo", { id: todo.id, category: "personal" });
  assert.equal(moved.project_id, null, "filing under a column untags the project");
  assert.equal((await call("update_todo", { id: todo.id, project_id: p.id })).category, null, "tagging a project clears the column");

  // notebook
  const note = await call("add_note", { title: `${tag} note`, body: "Idea", tags: ["Film", "apitest"], link: "https://example.com/ref", project_id: p.id, todo_title: `${tag} follow up`, todo_due: "2027-02-12" });
  assert.deepEqual(note.tags, ["film", "apitest"]); assert.equal(note.links[0].url, "https://example.com/ref"); assert.equal(note.todo.note_id, note.id);
  assert.ok((await call("list_notes", { tag: "apitest" })).some((x) => x.id === note.id));
  assert.ok((await call("list_notes", { search: `${tag} note` })).some((x) => x.id === note.id));
  const n2 = await call("update_note", { id: note.id, body: "Better idea", tags: ["random"] });
  assert.equal(n2.body, "Better idea"); assert.deepEqual(n2.tags, ["random"]); assert.equal(n2.title, `${tag} note`);

  const page = await call("get_project", { project_id: p.id });
  assert.equal(page.client.id, client.id);
  assert.deepEqual(page.timeline.map((x) => x.title).sort(), ["Edit", "Picture lock"]);
  assert.ok(page.open_todos.length >= 3); assert.ok(page.notes.some((x) => x.id === note.id));
  assert.deepEqual(page.files, []); assert.deepEqual(await call("list_project_files", { project_id: p.id }), []);
  assert.equal(page.project.links[0].url, "https://example.com/brief");
  await refused("delete_project_file", { id: NOBODY, confirm: true }, /No project file has the id/);

  // archive hides, delete removes (and needs confirmation)
  await call("update_project", { id: p.id, archived: true });
  assert.ok(!(await call("list_projects")).some((x) => x.id === p.id));
  assert.ok((await call("list_projects", { include_archived: true })).some((x) => x.id === p.id));
  await remove("delete_note", note.id, "list_notes", { limit: 500 });
  await remove("delete_project", p.id, "list_projects", { include_archived: true });
  const orphan = (await call("list_todos", { include_done: true })).filter((x) => x.title.startsWith(tag));
  assert.ok(orphan.length >= 3 && orphan.every((x) => x.project_id === null), "the project's to-dos are kept, untagged");
  for (const x of orphan) await call("delete_todo", { id: x.id, confirm: true });
  await remove("delete_client", client.id, "list_clients");
});

// ---------------- Gear ----------------
test("gear purchase list: add with link/price/notes, list, edit, mark purchased, delete", async () => {
  const item = await call("add_gear", { list: "buy", name: `${tag} 35mm lens`, category: "Lens", est_cost: "1,899.00", priority: "high", buy_url: "https://example.com/lens", notes: "For the doc shoot" });
  assert.equal(item.list, "buy"); assert.equal(Number(item.est_cost), 1899); assert.equal(item.buy_url, "https://example.com/lens"); assert.equal(item.notes, "For the doc shoot");
  const buy = await call("list_gear", { list: "buy" });
  assert.ok(buy.some((g) => g.id === item.id)); assert.ok(buy.every((g) => g.list === "buy"));
  assert.ok((await call("get_summary")).gear.to_buy >= 1);
  const edited = await call("update_gear", { id: item.id, est_cost: 1750, priority: "medium", notes: null });
  assert.equal(Number(edited.est_cost), 1750); assert.equal(edited.priority, "medium"); assert.equal(edited.notes, null); assert.equal(edited.buy_url, "https://example.com/lens");
  await refused("update_gear", { id: item.id, list: null }, /"list" can't be empty/);

  const bought = await call("mark_gear_purchased", { id: item.id, price_paid: 1700, purchased_on: "2026-11-20", location: "Shelf B" });
  assert.equal(bought.list, "inventory"); assert.equal(Number(bought.purchase_price), 1700); assert.equal(bought.purchased_on, "2026-11-20"); assert.equal(bought.location, "Shelf B");
  assert.equal(bought.buy_url, "https://example.com/lens", "the link is kept");
  assert.ok(!(await call("list_gear", { list: "buy" })).some((g) => g.id === item.id));
  assert.ok((await call("list_gear", { list: "inventory" })).some((g) => g.id === item.id));
  await refused("mark_gear_purchased", { id: item.id }, /not the purchase list/);
  await remove("delete_gear", item.id, "list_gear");

  // defaults: paid = the estimate, date = today
  const second = await call("add_gear", { list: "buy", name: `${tag} tripod`, est_cost: 400 });
  const b2 = await call("mark_gear_purchased", { id: second.id });
  assert.equal(Number(b2.purchase_price), 400); assert.match(b2.purchased_on, /^\d{4}-\d{2}-\d{2}$/);
  // the sell list uses the same table
  const sold = await call("update_gear", { id: second.id, list: "sell", ask_price: 300, sell_status: "listed", ebay_url: "https://www.ebay.com/itm/1" });
  assert.equal(sold.sell_status, "listed");
  await call("delete_gear", { id: second.id, confirm: true });
});

// ---------------- New Biz, finance, pins, settings ----------------
test("leads keep their next step on the to-do list", async () => {
  const lead = await call("add_lead", { name: `${tag} Lead`, company: "Acme", est_value: 12000, next_step: `${tag} send deck`, next_on: "2027-01-15" });
  assert.equal(lead.status, "lead");
  const linked = () => call("list_todos", { category: "newbiz", include_done: true }).then((l) => l.filter((x) => x.lead_id === lead.id));
  let todos = await linked();
  assert.equal(todos.length, 1); assert.equal(todos[0].title, `${tag} send deck`); assert.equal(todos[0].due_date, "2027-01-15");
  await call("update_lead", { id: lead.id, status: "meeting", next_step: `${tag} book call` });
  todos = await linked();
  assert.equal(todos.length, 1); assert.equal(todos[0].title, `${tag} book call`);
  assert.ok((await call("list_leads", { status: "meeting" })).some((x) => x.id === lead.id));
  await refused("update_lead", { id: lead.id, status: "ghosted" }, /one of: lead, contacted/);
  await remove("delete_lead", lead.id, "list_leads");
  assert.equal((await linked()).length, 0, "the lead's open to-do goes with it");
});
test("contacts, gifts and marketing numbers", async () => {
  const email = `${tag}@example.com`;
  const c = await call("add_contact", { email: email.toUpperCase(), name: "Test", tags: ["Clients"] });
  assert.equal(c.email, email); assert.equal(c.subscribed, true);
  await refused("add_contact", { email }, /already exists/);
  await refused("add_contact", { email: "not-an-email" }, /must be an email address/);
  assert.equal((await call("update_contact", { id: c.id, subscribed: false })).subscribed, false);
  assert.ok(!(await call("list_contacts", { subscribed_only: true })).some((x) => x.id === c.id));
  assert.deepEqual(await call("import_contacts", { contacts: [{ email }, { email: `${tag}-2@example.com`, name: "Two", company: "Co" }] }), { received: 2 });
  const all = await call("list_contacts");
  assert.equal(all.find((x) => x.id === c.id).name, "Test", "an existing address is left as it is");
  await refused("import_contacts", { contacts: [{ email: "nope" }] }, /Entry 1/);
  for (const x of all.filter((x) => x.email.startsWith(tag))) await call("delete_contact", { id: x.id, confirm: true });

  const g = await call("add_gift", { year: 2026, recipient: `${tag} recipient`, gift: "Coffee", cost: 45 });
  assert.equal(g.status, "idea");
  assert.equal((await call("update_gift", { id: g.id, status: "sent" })).status, "sent");
  assert.ok((await call("list_gifts", { year: 2026 })).some((x) => x.id === g.id));
  await remove("delete_gift", g.id, "list_gifts");

  const m = await call("record_metric", { channel: "website", metric: "visitors", value: 1234, recorded_on: "2020-01-01" });
  const again = await call("record_metric", { channel: "website", metric: "visitors", value: 1500, recorded_on: "2020-01-01" });
  assert.equal(again.id, m.id, "same day replaces"); assert.equal(Number(again.value), 1500);
  assert.ok((await call("list_metrics", { channel: "website" })).some((x) => x.id === m.id));
});
// The same list the New Biz panel shows. There is no delete tool, so this adds one fixed example.com link the first time
// and reuses it after that; remove it with the panel's × when done. Set BIZDEV_LINK_TEST=1 to run it.
test("New Biz links: add and edit through MCP, the same list as REST and the panel; files are left alone", { skip: !process.env.BIZDEV_LINK_TEST }, async () => {
  const TEST_URL = "https://example.com/apitest-bizdev-link";
  const before = await call("list_bizdev_links");
  const others = before.links.filter((l) => !l.url.startsWith(TEST_URL));
  const tool = async (name, args) => {
    const r = await mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
    assert.equal(r.status, 200);
    return { error: r.body.result.isError, value: r.body.result.isError ? r.body.result.content[0].text : JSON.parse(r.body.result.content[0].text) };
  };
  const existing = before.links.find((l) => l.url.startsWith(TEST_URL));
  if (!existing) {
    const added = await tool("add_bizdev_link", { url: TEST_URL.replace("https://", ""), label: "API test" });
    assert.equal(added.error, undefined, added.value);
    assert.deepEqual(added.value.added, { label: "API test", url: TEST_URL });
  } else if (existing.url !== TEST_URL) await tool("update_bizdev_link", { url: existing.url, new_url: TEST_URL });
  assert.match((await tool("add_bizdev_link", { url: TEST_URL })).value, /already on the list/);
  assert.match((await tool("add_bizdev_link", { url: "not a link" })).value, /doesn't look like a web address/);

  const renamed = await tool("update_bizdev_link", { url: TEST_URL, label: `API test ${tag}` });
  assert.equal(renamed.value.updated.label, `API test ${tag}`);
  const moved = await tool("update_bizdev_link", { url: TEST_URL, new_url: `${TEST_URL}?v=2` });
  assert.equal(moved.value.updated.url, `${TEST_URL}?v=2`);
  assert.match((await tool("update_bizdev_link", { url: "https://example.com/never-added" , label: "x" })).value, /No link/);
  assert.match((await tool("update_bizdev_link", { url: `${TEST_URL}?v=2` })).value, /Send new_url, label or both/);
  // REST reads the same record the MCP tools wrote (the New Biz page renders this same settings row).
  const after = await call("list_bizdev_links");
  assert.deepEqual(after.links.find((l) => l.url === `${TEST_URL}?v=2`), { label: `API test ${tag}`, url: `${TEST_URL}?v=2` });
  assert.deepEqual(after.links.filter((l) => !l.url.startsWith(TEST_URL)), others, "every other link is untouched and in order");
  assert.deepEqual(after.files, before.files, "files are untouched");
  assert.equal(after.drive_folder, before.drive_folder, "the Drive folder is untouched");
  await tool("update_bizdev_link", { url: `${TEST_URL}?v=2`, new_url: TEST_URL, label: "API test" });
});
test("finance: overhead lines feed the summary; cash comes from settings", async () => {
  const before = await call("get_finance_summary");
  const o = await call("add_overhead_item", { name: `${tag} rent`, category: "opex", monthly: 1000 });
  const after = await call("get_finance_summary");
  assert.equal(after.monthly_overhead.opex, before.monthly_overhead.opex + 1000);
  assert.equal((await call("update_overhead_item", { id: o.id, monthly: "2,500" })).monthly, 2500);
  await refused("add_overhead_item", { name: "x", category: "rent" }, /one of: salary, opex/);
  await remove("delete_overhead_item", o.id, "list_overhead");
  assert.equal((await call("get_finance_summary")).monthly_overhead.opex, before.monthly_overhead.opex);
});
test("cash flow projection: not-yet-invoiced amounts and New Biz leads land in the month they pay", async () => {
  const month = (n) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
  const before = await call("get_finance_summary");
  const row = (f, m) => f.projection.find((x) => x.month === m);
  const pay = await call("add_expected_payment", { label: `${tag} second half`, amount: 8000, expected_on: `${month(2)}-15` });
  const lead = await call("add_lead", { name: `${tag} Projected`, est_value: 20000, status: "proposal", project_start: `${month(1)}-01`, project_end: `${month(2)}-28`, paid_on: `${month(3)}-10`, probability: 40 });
  assert.equal(lead.probability, 40); assert.equal(lead.paid_on, `${month(3)}-10`);
  const after = await call("get_finance_summary");
  assert.equal(row(after, month(2)).confirmed_in, row(before, month(2)).confirmed_in + 8000);
  assert.equal(row(after, month(3)).projected_in, row(before, month(3)).projected_in, "below 70% odds counts as nothing");
  assert.equal(after.projection.length, 6, "six months ahead");
  assert.ok(after.projection.slice(1).every((m) => m.salary_out === after.monthly_overhead.salary && m.opex_out === after.monthly_overhead.opex));
  assert.equal(after.projection[0].salary_out, 0, "this month's salary was paid on the 27th of last month");
  // at 70% odds or more a lead is counted in full; below that, not at all
  await call("update_lead", { id: lead.id, probability: 70 });
  const full = await call("get_finance_summary");
  assert.equal(full.new_biz_projected.find((l) => l.lead_id === lead.id).weighted, 20000);
  assert.equal(row(full, month(3)).projected_in, row(before, month(3)).projected_in + 20000);
  await call("update_lead", { id: lead.id, probability: 69 });
  assert.equal((await call("get_finance_summary")).new_biz_projected.find((l) => l.lead_id === lead.id).weighted, 0);
  await call("update_lead", { id: lead.id, probability: 40 });
  assert.equal(after.not_yet_invoiced_total, before.not_yet_invoiced_total + 8000);
  assert.ok(after.new_biz_projected.some((l) => l.lead_id === lead.id && l.weighted === 0 && l.pays_in === month(3)));
  assert.equal(row(after, month(3)).ending_cash, row(before, month(3)).ending_cash + 8000, "confirmed money carries forward");
  // no pay date: falls back to a month after the project ends; a lead that is won or lost drops out
  await call("update_lead", { id: lead.id, paid_on: null, probability: null });
  const fallback = (await call("get_finance_summary")).new_biz_projected.find((l) => l.lead_id === lead.id);
  assert.equal(fallback.pays_in, month(3)); assert.equal(fallback.probability, 50, "default odds for a proposal");
  // two payment dates: half lands in each month
  await call("update_lead", { id: lead.id, paid_on: `${month(1)}-05`, paid_on_2: `${month(4)}-20`, probability: 80 });
  const split = await call("get_finance_summary");
  assert.deepEqual(split.new_biz_projected.find((l) => l.lead_id === lead.id).payments, [{ month: month(1), amount: 10000 }, { month: month(4), amount: 10000 }]);
  assert.equal(row(split, month(1)).projected_in, row(before, month(1)).projected_in + 10000);
  assert.equal(row(split, month(4)).projected_in, row(before, month(4)).projected_in + 10000);
  const twoLines = await call("move_lead_to_not_yet_invoiced", { id: lead.id, amount: 20001 });
  assert.deepEqual(twoLines.payments.map((x) => [Number(x.amount), x.expected_on]), [[10000.5, `${month(1)}-05`], [10000.5, `${month(4)}-20`]]);
  assert.match(twoLines.payments[0].label, /payment 1 of 2/);
  for (const x of twoLines.payments) await call("delete_expected_payment", { id: x.id, confirm: true });
  await call("update_lead", { id: lead.id, status: "proposal", paid_on: null, paid_on_2: null, probability: null });
  // landing it: the money moves to the confirmed list, a project is created, the lead is won
  const moved = await call("move_lead_to_not_yet_invoiced", { id: lead.id, new_project_title: `${tag} Landed` });
  assert.equal(moved.lead.status, "won"); assert.equal(Number(moved.payment.amount), 20000); assert.equal(moved.payment.expected_on, `${month(2)}-28`);
  const landed = (await call("list_projects", { kind: "branded" })).find((x) => x.title === `${tag} Landed`);
  assert.equal(moved.payment.project_id, landed.id);
  const fin2 = await call("get_finance_summary");
  assert.ok(!fin2.new_biz_projected.some((l) => l.lead_id === lead.id)); assert.ok(fin2.not_yet_invoiced.some((x) => x.id === moved.payment.id));
  await refused("move_lead_to_not_yet_invoiced", { id: lead.id, project_id: landed.id, new_project_title: "x" }, /not both/);
  await call("delete_expected_payment", { id: moved.payment.id, confirm: true });
  await call("delete_project", { id: landed.id, confirm: true });
  await call("update_lead", { id: lead.id, status: "lost" });
  assert.ok(!(await call("get_finance_summary")).new_biz_projected.some((l) => l.lead_id === lead.id));
  await refused("update_lead", { id: lead.id, project_end: `${month(0)}-01` }, /end date is before/);
  await refused("add_expected_payment", { label: "x", amount: -1, expected_on: `${month(1)}-01` }, /at least 0/);
  await refused("add_expected_payment", { label: "x", amount: 5 }, /Missing "expected_on"/);
  assert.equal((await call("update_expected_payment", { id: pay.id, amount: 9000 })).amount, 9000);
  await remove("delete_expected_payment", pay.id, "list_expected_payments");
  await call("delete_lead", { id: lead.id, confirm: true });
  assert.equal((await call("get_finance_summary")).not_yet_invoiced_total, before.not_yet_invoiced_total);
});
test("pins", async () => {
  const p = await call("add_pin", { image_url: "https://example.com/still.jpg", caption: `${tag} still` });
  assert.equal((await call("update_pin", { id: p.id, source_url: "https://example.com/film" })).source_url, "https://example.com/film");
  await refused("update_pin", { id: p.id, image_url: null }, /can't be empty/);
  await remove("delete_pin", p.id, "list_pins");
});
test("settings: only the safe ones can be read or changed, and are put back", async () => {
  const s = await call("get_settings");
  assert.deepEqual(Object.keys(s).sort(), ["appearance", "cash_on_hand", "dashboard_layout", "feeds", "inspiration_sources", "note", "timezone"]);
  assert.ok(!/token|secret|refresh|qbo_snapshot|hash/i.test(JSON.stringify(s)), "no secrets or sync state");
  await call("update_settings", { timezone: "America/New_York", cash_on_hand: 54321, feeds: ["https://example.com/feed.xml"] });
  const changed = await call("get_settings");
  assert.equal(changed.timezone, "America/New_York"); assert.equal(changed.cash_on_hand, 54321); assert.deepEqual(changed.feeds, ["https://example.com/feed.xml"]);
  const fin = await call("get_finance_summary");
  assert.ok(["quickbooks", "live bank balances"].includes(fin.cash_source) || fin.cash === 54321, "the hand-entered figure is used when no live source is set up");
  assert.ok(!/simplefin\.org|:\/\/[^/\s]*:[^/\s]*@/i.test(JSON.stringify(fin)), "the bank access URL never appears");
  await refused("update_settings", { feeds: ["not a url"] }, /Entry 1 of "feeds"/);
  await refused("update_settings", {}, /at least one setting/);
  await call("update_settings", { timezone: s.timezone, cash_on_hand: s.cash_on_hand, ...(s.feeds ? { feeds: s.feeds } : {}) });

  const look = await call("set_page_appearance", { page: "gear", background_color: "#04656B" });
  assert.equal(look.background_color, "#04656b");
  const look2 = await call("set_page_appearance", { page: "gear", header_url: "https://example.com/h.jpg" });
  assert.equal(look2.background_color, "#04656b", "other fields are kept");
  await call("set_page_appearance", { page: "gear", header_url: null, background_color: null });
  await refused("set_page_appearance", { page: "all", header_url: "https://example.com/h.jpg" }, /no header image/);
  await refused("set_page_appearance", { page: "admin", background_color: "#000000" }, /one of: all, dashboard/);

  if (s.dashboard_layout) {
    assert.deepEqual((await call("set_dashboard_layout", { layout: s.dashboard_layout })).layout, s.dashboard_layout);
    await refused("set_dashboard_layout", { layout: [{ id: "now", span: "s5" }] }, /span/);
    await refused("set_dashboard_layout", { layout: [{ id: "now", span: "s4" }, { id: "now", span: "s4" }] }, /only once/);
  }
});
test("sync tools report plainly when a service isn't connected", async () => {
  for (const [tool, pattern] of [["sync_calendar", /Google/], ["sync_notebook", /Google/], ["sync_quickbooks", /QuickBooks/], ["refresh_metrics", /analytics keys|recorded/]]) {
    const r = await raw(tool, {});
    if (r.status !== 200) assert.match(r.body.error, pattern, tool);
  }
});
test("mood board: add a link, move it, delete it", { skip: !process.env.MOOD_TEST_URL }, async () => {
  const p = await call("add_project", { title: `${tag} Mood`, kind: "narrative" });
  const item = await call("add_mood_link", { project_id: p.id, url: process.env.MOOD_TEST_URL });
  assert.equal(item.project_id, p.id); assert.ok(item.image_url, "the preview image was found");
  const moved = await call("move_mood_item", { id: item.id, x: 500, y: 10, w: 300 });
  assert.equal(Number(moved.x), 500); assert.equal(Number(moved.y), 10); assert.equal(Number(moved.w), 300);
  await refused("move_mood_item", { id: item.id }, /at least one/);
  await refused("add_mood_link", { project_id: p.id, url: "https://example.com", x: 5000 }, /at most 1000/);
  await remove("delete_mood_item", item.id, "list_mood_items", { project_id: p.id });
  await call("delete_project", { id: p.id, confirm: true });
});
