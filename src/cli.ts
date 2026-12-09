import { pathToFileURL } from "node:url";

import { addJobs, isStatus, loadStore, saveStore, setStatus, summarize } from "./queue.ts";

const USAGE = [
  "usage:",
  "  capq add <path...> [--store q.json]",
  "  capq list [--status queued] [--store q.json]",
  "  capq mark <id> <status> [--store q.json]",
  "  capq summary [--store q.json]"
].join("\n");

interface Options {
  store: string;
  status: string | undefined;
  json: boolean;
  rest: string[];
}

function parseOptions(argv: string[]): Options {
  const opts: Options = { store: "q.json", status: undefined, json: false, rest: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--store" || arg === "--status") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) throw new Error(`${arg} needs a value`);
      if (arg === "--store") opts.store = value;
      else opts.status = value;
      i += 1;
    } else if (arg === "--json") {
      opts.json = true;
    } else if (arg.startsWith("--")) {
      throw new Error(`unknown flag: ${arg}`);
    } else {
      opts.rest.push(arg);
    }
  }
  return opts;
}

function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function commandAdd(opts: Options): number {
  if (opts.rest.length === 0) throw new Error("add needs at least one path");
  const store = loadStore(opts.store);
  const result = addJobs(store, opts.rest, nowIso());
  saveStore(opts.store, store);
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return 0;
  }
  for (const job of result.added) process.stdout.write(`queued ${job.id} ${job.source}\n`);
  for (const source of result.skipped) process.stdout.write(`skipped ${source}\n`);
  process.stdout.write(`${result.added.length} added, ${result.skipped.length} skipped\n`);
  return 0;
}

function commandList(opts: Options): number {
  const store = loadStore(opts.store);
  const wanted = opts.status;
  if (wanted !== undefined && !isStatus(wanted)) throw new Error(`bad status: ${wanted}`);
  const jobs = store.jobs.filter((job) => wanted === undefined || job.status === wanted);
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(jobs, null, 2)}\n`);
    return 0;
  }
  for (const job of jobs) process.stdout.write(`${job.id} ${job.status.padEnd(7)} ${job.source}\n`);
  process.stdout.write(`${jobs.length} job(s)\n`);
  return 0;
}

function commandMark(opts: Options): number {
  const [id, status] = opts.rest;
  if (id === undefined || status === undefined) throw new Error("mark needs an id and a status");
  if (!isStatus(status)) throw new Error(`bad status: ${status}`);
  const store = loadStore(opts.store);
  const job = setStatus(store, id, status, nowIso());
  saveStore(opts.store, store);
  process.stdout.write(`${job.id} ${job.status} attempts=${job.attempts}\n`);
  return 0;
}

function commandSummary(opts: Options): number {
  const counts = summarize(loadStore(opts.store));
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(counts, null, 2)}\n`);
    return 0;
  }
  for (const [status, count] of Object.entries(counts)) {
    process.stdout.write(`${status.padEnd(7)} ${count}\n`);
  }
  return 0;
}

export function main(argv: string[]): number {
  if (argv.length === 0) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const command = argv[0];
  if (command === "--help" || command === "-h") {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  try {
    const opts = parseOptions(argv.slice(1));
    if (command === "add") return commandAdd(opts);
    if (command === "list") return commandList(opts);
    if (command === "mark") return commandMark(opts);
    if (command === "summary") return commandSummary(opts);
    process.stderr.write(`unknown command: ${command}\n${USAGE}\n`);
    return 2;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`capq: ${message}\n`);
    return message.startsWith("unknown job") ? 3 : 2;
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = main(process.argv.slice(2));
}
