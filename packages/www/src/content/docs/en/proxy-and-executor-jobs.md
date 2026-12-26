---
title: Jobs, Tickets and Polling
description: How machine-plane commands run as jobs, how clients reattach, and what happens to follow-up steps
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: en
---

# Jobs, tickets and polling

Every machine-plane command runs on the machine as a job. A dropped connection never stops the work, and any client can pick the job up again by its id. For the execution model, see [Proxy & Executor](/en/docs/proxy-and-executor).

## Attach window

The executor streams a job's events for up to 20 seconds, with a heartbeat every 10 seconds while quiet.

- A job that finishes inside the window returns its result in the same request.
- A longer job returns `state: running` with the job id, after a line naming the machine and any overlapping jobs.

The client then polls for events after the last line it saw, backing off between empty answers, and can cancel the job. Both calls apply the same policy as the command that started it.

## Manage jobs from the CLI

Each invocation writes a ticket in the CLI's config directory.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` exits with the job's exit code. When the job succeeded but a follow-up step failed or is still pending, it exits with 1. Ctrl-C during a follow detaches without cancelling.

## Follow-up steps

Work that follows a job, such as recording a result in the config or printing a listing, is a **step** recorded on the ticket and on the machine. A step runs once, in whichever place first sees the job finish: the command itself, `rdc job wait`, the notice printed by the next command, or the executor's poll.

- A success step runs only when the job succeeded. A failure step, such as a rollback, runs only when it failed or was cancelled.
- A job that finishes inside the attach window completes its steps even if the client disconnected.
- Steps run only for the config that started the job. Any other config shows `N steps pending for config <name>`.
- The next command's notice runs pending steps for up to 20 seconds, in interactive text runs only. Under `-o json`, `-q` or MCP it runs nothing and prints `steps pending: rdc job wait <id>` on stderr.
- A step that runs after its command has ended does nothing when what it was meant for has changed since. Before it deletes something for good, it asks a person at a terminal; when no person can answer, it does not delete it and names the command to run.
- While steps wait, the service keeps running, but DNS names, certificate sync, the URL listing after `repo up`, backup schedules of a fork, migration or restore, and the base record for the next push are delayed. `rdc job list` shows `steps pending`.

## Overlapping jobs

A start that overlaps a live job on the same repository or machine prints a warning with the command that attaches to it. When the overlap policy refuses the start, the command exits with 15 (`BUSY`) and the refusal lists the overlapping jobs.

## Commands that are not jobs

Interactive commands (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), client-side transfers (`repo sync upload`, `download` and `status`, `backup upload` and `download`), the `job` commands, `serve`, `cluster kubeconfig` and `machine access push` do not run as jobs. The local OpenTofu legs of `machine provision` and `deprovision` run on the client. Every other machine-plane command is a job.

## Retention

| Job | Kept for |
|---|---|
| Finished read-only job | 1 hour |
| Any other finished job | 7 days |
| Job with an unclaimed step | 7 days |
| Running job | Never collected |

The spool holds at most 2000 finished jobs and 256 MiB, oldest first, skipping jobs with unclaimed steps. Collection runs when a job starts, at most once an hour.

## Related

- [Proxy & Executor](/en/docs/proxy-and-executor)
- [Web Console](/en/docs/web-console)
- [Access and machine passes](/en/docs/proxy-and-executor-access)
