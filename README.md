# capq-queue

Caption job queue backed by a single JSON file. No daemon, no database, no network calls.

```sh
node --experimental-strip-types src/cli.ts add img/ --store q.json
```

```
queued job-3f9c1a2b7d40 img/one.jpg
queued job-58ad0c7e91b2 img/two.jpg
2 added, 0 skipped
```

The queue is just that file. Inspect it any time:

```sh
node --experimental-strip-types src/cli.ts summary --store q.json
```

```
queued  2
running 0
done    0
failed  0
```

## How it works

`add` turns every path argument into one job with a content-derived id, a
`queued` status, and a timestamp. Paths that already have a queued or running
job are skipped, so re-running a scan is safe.

`mark` moves a job between `queued`, `running`, `done`, and `failed`. Moving to
`running` bumps the attempt counter, which keeps retries visible in the store.

Writes go to a temporary file first and are renamed over the store, so a crash
mid-write cannot leave half a JSON document behind.

## Commands

| command | behaviour |
| --- | --- |
| `add <path...>` | queue one job per path, skipping active duplicates |
| `list [--status s]` | print jobs, optionally filtered by status |
| `mark <id> <status>` | set a job status, counting attempts on `running` |
| `summary` | count jobs per status |

Every command takes `--store <file>` (default `q.json`), and the read commands
take `--json`. Exit codes: `0` success, `2` bad usage, `3` unknown job id.

## Store format

```json
{
  "version": 1,
  "jobs": [
    { "id": "job-3f9c1a2b7d40", "source": "img/one.jpg", "status": "queued",
      "attempts": 0, "createdAt": "2024-05-01T10:00:00Z",
      "updatedAt": "2024-05-01T10:00:00Z", "note": "" }
  ]
}
```

## Development

```sh
node --test --experimental-strip-types tests/
```

Tests cover deduplication, status transitions, attempt counting, and the store
round trip.

## Limitations

One writer at a time; there is no file locking. Duplicate detection compares the
path string exactly, so `img/one.jpg` and `./img/one.jpg` become separate jobs.
