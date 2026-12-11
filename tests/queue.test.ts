import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { main } from "../src/cli.ts";
import {
  addJobs,
  emptyStore,
  findJob,
  isStatus,
  loadStore,
  saveStore,
  setStatus,
  summarize
} from "../src/queue.ts";

const NOW = "2024-05-01T10:00:00Z";

function tempStore(): string {
  const dir = mkdtempSync(join(tmpdir(), "capq-"));
  return join(dir, "q.json");
}

test("missing store loads empty", () => {
  assert.deepEqual(loadStore(tempStore()), emptyStore());
});

test("save and load round trip", () => {
  const file = tempStore();
  const store = emptyStore();
  addJobs(store, ["img/a.jpg"], NOW);
  saveStore(file, store);
  const again = loadStore(file);
  assert.equal(again.jobs.length, 1);
  assert.equal(again.jobs[0].source, "img/a.jpg");
  assert.equal(again.jobs[0].status, "queued");
});

test("active sources are skipped", () => {
  const store = emptyStore();
  assert.equal(addJobs(store, ["img/a.jpg", "img/b.jpg"], NOW).added.length, 2);
  const second = addJobs(store, ["img/a.jpg"], NOW);
  assert.deepEqual(second.skipped, ["img/a.jpg"]);
  assert.equal(store.jobs.length, 2);
});

test("finished jobs can be queued again", () => {
  const store = emptyStore();
  const first = addJobs(store, ["img/a.jpg"], NOW).added[0];
  setStatus(store, first.id, "done", NOW);
  const second = addJobs(store, ["img/a.jpg"], "2024-05-01T11:00:00Z");
  assert.equal(second.added.length, 1);
  assert.equal(store.jobs.length, 2);
});

test("running status counts an attempt", () => {
  const store = emptyStore();
  const job = addJobs(store, ["img/a.jpg"], NOW).added[0];
  setStatus(store, job.id, "running", NOW);
  setStatus(store, job.id, "failed", NOW);
  assert.equal(findJob(store, job.id)?.attempts, 1);
});

test("unknown id throws", () => {
  assert.throws(() => setStatus(emptyStore(), "job-missing", "done", NOW), /unknown job/);
});

test("summary counts every status", () => {
  const store = emptyStore();
  const jobs = addJobs(store, ["a", "b", "c"], NOW).added;
  setStatus(store, jobs[0].id, "done", NOW);
  setStatus(store, jobs[1].id, "failed", NOW);
  assert.deepEqual(summarize(store), { queued: 1, running: 0, done: 1, failed: 1 });
});

test("status guard rejects unknown words", () => {
  assert.equal(isStatus("queued"), true);
  assert.equal(isStatus("paused"), false);
});

test("cli add writes the store", () => {
  const file = tempStore();
  assert.equal(main(["add", "img/a.jpg", "--store", file]), 0);
  const raw = JSON.parse(readFileSync(file, "utf8")) as { jobs: unknown[] };
  assert.equal(raw.jobs.length, 1);
});

test("cli mark reports unknown job", () => {
  assert.equal(main(["mark", "job-missing", "done", "--store", tempStore()]), 3);
});
