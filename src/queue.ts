import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export type JobStatus = "queued" | "running" | "done" | "failed";

export interface CaptionJob {
  id: string;
  source: string;
  status: JobStatus;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  note: string;
}

export interface Store {
  version: 1;
  jobs: CaptionJob[];
}

export interface AddResult {
  added: CaptionJob[];
  skipped: string[];
}

const STATUSES: readonly JobStatus[] = ["queued", "running", "done", "failed"];
const ACTIVE: readonly JobStatus[] = ["queued", "running"];

export function isStatus(value: string): value is JobStatus {
  return STATUSES.includes(value as JobStatus);
}

export function emptyStore(): Store {
  return { version: 1, jobs: [] };
}

function normalizeJob(raw: Partial<CaptionJob>): CaptionJob {
  const status = typeof raw.status === "string" && isStatus(raw.status) ? raw.status : "queued";
  const source = typeof raw.source === "string" && raw.source.length > 0 ? raw.source : "unknown";
  return {
    id: typeof raw.id === "string" && raw.id.length > 0 ? raw.id : jobId(source, "1970-01-01T00:00:00Z"),
    source,
    status,
    attempts: Number.isInteger(raw.attempts) && (raw.attempts as number) >= 0 ? (raw.attempts as number) : 0,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "1970-01-01T00:00:00Z",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "1970-01-01T00:00:00Z",
    note: typeof raw.note === "string" ? raw.note : ""
  };
}

export function loadStore(file: string): Store {
  if (!existsSync(file)) return emptyStore();
  const raw = readFileSync(file, "utf8").trim();
  if (raw === "") return emptyStore();
  const parsed = JSON.parse(raw) as Partial<Store>;
  if (parsed.version !== 1 || !Array.isArray(parsed.jobs)) {
    throw new Error(`unsupported store format: ${file}`);
  }
  return { version: 1, jobs: parsed.jobs.map((job) => normalizeJob(job)) };
}

export function saveStore(file: string, store: Store): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const body = `${JSON.stringify(store, null, 2)}\n`;
  writeFileSync(tmp, body, "utf8");
  renameSync(tmp, file);
}

export function jobId(source: string, now: string): string {
  const digest = createHash("sha256").update(`${source}|${now}`).digest("hex");
  return `job-${digest.slice(0, 12)}`;
}

export function addJobs(store: Store, sources: string[], now: string): AddResult {
  const added: CaptionJob[] = [];
  const skipped: string[] = [];
  const active = new Set(
    store.jobs.filter((job) => ACTIVE.includes(job.status)).map((job) => job.source)
  );
  for (const raw of sources) {
    const source = raw.trim();
    if (source === "") continue;
    if (active.has(source)) {
      skipped.push(source);
      continue;
    }
    active.add(source);
    const job: CaptionJob = {
      id: jobId(source, now),
      source,
      status: "queued",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
      note: ""
    };
    store.jobs.push(job);
    added.push(job);
  }
  return { added, skipped };
}

export function findJob(store: Store, id: string): CaptionJob | undefined {
  return store.jobs.find((job) => job.id === id);
}

export function setStatus(store: Store, id: string, status: JobStatus, now: string): CaptionJob {
  const job = findJob(store, id);
  if (job === undefined) throw new Error(`unknown job: ${id}`);
  if (status === "running") job.attempts += 1;
  job.status = status;
  job.updatedAt = now;
  return job;
}

export function summarize(store: Store): Record<JobStatus, number> {
  const counts: Record<JobStatus, number> = { queued: 0, running: 0, done: 0, failed: 0 };
  for (const job of store.jobs) counts[job.status] += 1;
  return counts;
}
