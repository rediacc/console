/**
 * Background fix runs (FX4 of agent/plans/PLAN-ai-security-fixes-mobile.md, Design H2-H4): "Fix
 * with AI" starts a background task with the case id and plan hash; it pauses on an approver card
 * and resumes on its answer, waits on a team-admin hold that no approval releases and resumes on a
 * rebuilt fix run context, and a lapsed session key leaves it suspended and resumable with the same
 * plan hash only.
 */

import {
  eligibleStrategies,
  type FixPlan,
  type FixRunContext,
  planHash,
} from "@rediacc/shared/advisory";
import { FIX_QUESTION_APPROVER_REQUIRED } from "@rediacc/shared/ai/question";
import type { AiEvent } from "@rediacc/shared/cli-contract/wire";
import { describe, expect, it } from "vitest";
import { taskResumeMessage } from "../../serve/ai-task-routes.js";
import {
  BackgroundTasks,
  MAX_SUSPENDED_PER_USER,
  MAX_TASKS_PER_USER,
  SESSION_EXPIRED_REASON,
  type TaskEnd,
  type TaskStep,
} from "../background-task.js";
import {
  FixQuestionCards,
  isJudgedAnswer,
  type JudgedAnswer,
} from "../fix-question-cards.js";
import { approverCard, strategyQuestion } from "../fix-questions.js";

const OWNER = "org\u0000alice";

const plan: FixPlan = {
  advisoryId: "RDC-2026-0001",
  revision: 1,
  strategy: "S3",
  repos: ["shop"],
  coverage: "strategy-repo",
  steps: [
    {
      pathKey: "repo promote",
      params: {},
      positionals: { ref: "shop:fix" },
      repo: "shop",
      dataLoss: "certain",
    },
  ],
};

const CARD = approverCard([
  strategyQuestion(eligibleStrategies(new Set(["fixed-image-available"]))),
]);

/** A card with no approver question. */
const PLAIN_QUESTIONS = [
  {
    header: "Target",
    question: "Which fork?",
    options: [{ label: "shop:a" }, { label: "shop:b" }],
  },
];

const QUESTION = {
  type: "question",
  toolCallId: "q-strategy",
  questions: CARD.questions,
} as AiEvent;

const TEAM_ADMIN_HOLD = {
  type: "approval_required",
  toolCallId: "call-promote",
  name: "repo_promote",
  input: { ref: "shop:fix" },
  approvalToken: "tok",
  command: {
    pathKey: "repo promote",
    params: {},
    positionals: { ref: "shop:fix" },
  },
  risk: "grand",
  reason: "waits for a team admin",
  code: "AI_HOLD_TEAM_ADMIN",
} as AiEvent;

async function contextFor(
  over: Partial<FixRunContext> = {},
): Promise<FixRunContext> {
  const hash = await planHash(plan);
  return {
    caseId: "case-1",
    plan,
    planHash: hash,
    dataLossAnswered: [],
    approval: null,
    ...over,
  };
}

/** A scripted fix task: each step does what the script's next entry says and records its input. */
function fixHarness(script: ((input: TaskStep) => void)[], hash: string) {
  const tasks = new BackgroundTasks();
  const seen: TaskStep[] = [];
  const ended: TaskEnd[] = [];
  const alive = { value: true };
  let index = 0;
  const start = (taskId = "conv-fix") =>
    tasks.start({
      owner: OWNER,
      taskId,
      step: (input) => {
        seen.push(input);
        script[index++]?.(input);
        return Promise.resolve();
      },
      beginRun: () => ({
        end: (outcome) => {
          ended.push(outcome);
          return Promise.resolve();
        },
      }),
      sessionAlive: () => alive.value,
      fix: { caseId: "case-1", planHash: hash },
    });
  return { tasks, seen, ended, alive, start };
}

describe("a background fix task", () => {
  it("starts with the case id and plan hash and pauses on an approver card until it is answered", async () => {
    const hash = (await contextFor()).planHash;
    const h = fixHarness([(i) => i.emit(QUESTION), () => undefined], hash);
    const started = h.start();
    expect(started).toMatchObject({
      ok: true,
      task: { fix: { caseId: "case-1", planHash: hash } },
    });
    await h.tasks.settled("conv-fix");
    expect(h.tasks.get(OWNER, "conv-fix")).toMatchObject({
      state: "needs_answer",
      asked: { toolCallId: "q-strategy", approver: true },
    });
    const pick = CARD.questions[0]?.options[0]?.label ?? "";
    const answers = [{ selected: [pick] }];
    // An answer judged for another card leaves the task waiting on its own.
    const other = new FixQuestionCards().judge(
      "org",
      "conv-fix",
      {
        toolCallId: "q-other",
        questions: PLAIN_QUESTIONS,
        answers: [{ selected: ["shop:a"] }],
      },
      { attested: true, attestedApprover: true, fixRun: false },
    );
    expect(other.ok).toBe(true);
    expect(other.ok && h.tasks.answer(OWNER, "conv-fix", other, "Ada")).toBe(
      false,
    );
    // The card the task's own step streamed is an approver card, so an answer the account did not attest as an approver's leaves the task waiting (review finding 7fe1bb4f.1).
    // A judge that never held the card refuses a member's answer to a page copy with the approver flags rewritten away (review finding b1e631b5.2).
    const stripped = CARD.questions.map(({ approver: _approver, ...q }) => q);
    const member = { attested: true, attestedApprover: false, fixRun: false };
    const lost = new FixQuestionCards().judge(
      "org",
      "conv-fix",
      { toolCallId: "q-strategy", questions: stripped, answers },
      member,
    );
    expect(lost).toMatchObject({
      ok: false,
      code: FIX_QUESTION_APPROVER_REQUIRED,
    });
    // The task still holds its own line: a member's answer judged against a held copy without the flags leaves it waiting.
    const strippedCards = new FixQuestionCards();
    strippedCards.remember("org", "conv-fix", {
      toolCallId: "q-strategy",
      questions: stripped,
    });
    const rewritten = strippedCards.judge(
      "org",
      "conv-fix",
      { toolCallId: "q-strategy", questions: stripped, answers },
      member,
    );
    expect(rewritten.ok).toBe(true);
    expect(
      rewritten.ok && h.tasks.answer(OWNER, "conv-fix", rewritten, "Cem"),
    ).toBe(false);
    expect(h.tasks.get(OWNER, "conv-fix")?.state).toBe("needs_answer");
    // FX4 guard: an answer the judge never returned is refused, however well it is shaped, so a
    // caller cannot skip FixQuestionCards.judge.
    const forged: JudgedAnswer = {
      ok: true,
      conversationId: "conv-fix",
      record: { toolCallId: "q-strategy", questions: CARD.questions, answers },
      stepDigest: null,
      attestedApprover: true,
    };
    expect(isJudgedAnswer(forged)).toBe(false);
    expect(h.tasks.answer(OWNER, "conv-fix", forged, "Ada")).toBe(false);
    expect(h.tasks.get(OWNER, "conv-fix")?.state).toBe("needs_answer");
    // A verdict judged in another conversation, for a card with the same toolCallId, resumes nothing here.
    const elsewhere = new FixQuestionCards();
    elsewhere.remember("org", "conv-other", {
      toolCallId: "q-strategy",
      questions: CARD.questions,
    });
    const crossed = elsewhere.judge(
      "org",
      "conv-other",
      { toolCallId: "q-strategy", questions: CARD.questions, answers },
      { attested: true, attestedApprover: true, fixRun: true },
    );
    expect(crossed.ok).toBe(true);
    expect(
      crossed.ok && h.tasks.answer(OWNER, "conv-fix", crossed, "Ada"),
    ).toBe(false);
    expect(h.tasks.get(OWNER, "conv-fix")?.state).toBe("needs_answer");
    // Control: the same answer judged against the card this executor holds, attested, resumes it.
    const cards = new FixQuestionCards();
    cards.remember("org", "conv-fix", {
      toolCallId: "q-strategy",
      questions: CARD.questions,
    });
    const judged = cards.judge(
      "org",
      "conv-fix",
      { toolCallId: "q-strategy", questions: CARD.questions, answers },
      { attested: true, attestedApprover: true, fixRun: true },
    );
    expect(isJudgedAnswer(judged)).toBe(true);
    expect(judged.ok && h.tasks.answer(OWNER, "conv-fix", judged, "Ada")).toBe(
      true,
    );
    await h.tasks.settled("conv-fix");
    expect(h.seen[1]).toMatchObject({
      resumed: true,
      answered: { toolCallId: "q-strategy", answeredBy: "Ada" },
    });
    expect(h.seen[1]?.held).toBeUndefined();
    expect(taskResumeMessage(h.seen[1] as TaskStep)).toBe(
      `Ada answered the question card:\nStrategy: ${pick}\nContinue from these answers.`,
    );
    expect(h.tasks.get(OWNER, "conv-fix")?.state).toBe("succeeded");
  });

  it("control: a plain card the task asked is answered without an attested approver", async () => {
    const hash = (await contextFor()).planHash;
    const plain = {
      type: "question",
      toolCallId: "q-plain",
      questions: PLAIN_QUESTIONS,
    } as AiEvent;
    const h = fixHarness([(i) => i.emit(plain), () => undefined], hash);
    h.start();
    await h.tasks.settled("conv-fix");
    expect(h.tasks.get(OWNER, "conv-fix")?.asked).toEqual({
      toolCallId: "q-plain",
      approver: false,
    });
    const cards = new FixQuestionCards();
    cards.remember("org", "conv-fix", {
      toolCallId: "q-plain",
      questions: PLAIN_QUESTIONS,
    });
    const judged = cards.judge(
      "org",
      "conv-fix",
      {
        toolCallId: "q-plain",
        questions: PLAIN_QUESTIONS,
        answers: [{ selected: ["shop:a"] }],
      },
      { attested: true, attestedApprover: false, fixRun: false },
    );
    expect(judged.ok && h.tasks.answer(OWNER, "conv-fix", judged, "Cem")).toBe(
      true,
    );
  });

  it("waits on a team-admin hold that an approval never releases, and resumes on the rebuilt context", async () => {
    const base = await contextFor();
    const h = fixHarness(
      [(i) => i.emit(TEAM_ADMIN_HOLD), () => undefined],
      base.planHash,
    );
    h.start();
    await h.tasks.settled("conv-fix");
    expect(h.tasks.get(OWNER, "conv-fix")).toMatchObject({
      state: "needs_approver",
      heldCall: { toolCallId: "call-promote", code: "AI_HOLD_TEAM_ADMIN" },
    });
    // An approval of the held call does not release a fix hold.
    expect(h.tasks.approve(OWNER, "conv-fix", "call-promote")).toBe(false);
    // A context for another case does not either.
    expect(
      h.tasks.resumeFix(OWNER, "conv-fix", "call-promote", {
        ...base,
        caseId: "case-2",
      }),
    ).toBe(false);
    const approved = await contextFor({
      approval: {
        approvalId: "appr-1",
        planHash: base.planHash,
        coverage: "strategy-repo",
        decidedBy: { userId: "u-admin", name: "Ada", role: "team_admin" },
        decidedAt: "2026-12-01T15:00:00.000Z",
        attested: true,
      },
    });
    expect(h.tasks.resumeFix(OWNER, "conv-fix", "call-promote", approved)).toBe(
      true,
    );
    await h.tasks.settled("conv-fix");
    expect(h.seen[1]).toMatchObject({ resumed: true, fix: approved });
    expect(h.seen[1]?.held).toMatchObject({ toolCallId: "call-promote" });
    expect(taskResumeMessage(h.seen[1] as TaskStep)).toMatch(
      /team admin answered.*repo_promote/,
    );
    expect(h.tasks.get(OWNER, "conv-fix")?.state).toBe("succeeded");
  });

  it("control: an ordinary hold in a fix task still waits as needs_approval and an approval releases it", async () => {
    const hash = (await contextFor()).planHash;
    const ask = { ...TEAM_ADMIN_HOLD, code: "AI_HOLD_ASK" } as AiEvent;
    const h = fixHarness([(i) => i.emit(ask), () => undefined], hash);
    h.start();
    await h.tasks.settled("conv-fix");
    expect(h.tasks.get(OWNER, "conv-fix")?.state).toBe("needs_approval");
    expect(h.tasks.approve(OWNER, "conv-fix", "call-promote")).toBe(true);
  });

  it("a lapsed session key suspends it with its plan hash; only the same hash resumes it, with no second approval", async () => {
    const hash = (await contextFor()).planHash;
    const h = fixHarness(
      [(i) => i.emit(TEAM_ADMIN_HOLD), () => undefined],
      hash,
    );
    h.start();
    await h.tasks.settled("conv-fix");
    h.alive.value = false;
    h.tasks.sweep();
    expect(h.tasks.get(OWNER, "conv-fix")).toMatchObject({
      state: "suspended",
      reason: SESSION_EXPIRED_REASON,
      fix: { caseId: "case-1", planHash: hash },
    });
    expect(h.ended).toEqual([]);
    // A suspended task holds no live slot.
    for (let n = 0; n < MAX_TASKS_PER_USER; n += 1) {
      expect(
        h.tasks.start({
          owner: OWNER,
          taskId: `other-${String(n)}`,
          step: () => new Promise<void>(() => undefined),
          beginRun: () => ({ end: () => Promise.resolve() }),
          sessionAlive: () => true,
        }).ok,
      ).toBe(true);
    }
    // At the cap even the right hash waits for a free slot.
    expect(
      h.tasks.resume(OWNER, "conv-fix", {
        planHash: hash,
        sessionAlive: () => true,
      }),
    ).toBe(false);
    await h.tasks.cancel(OWNER, "other-0");
    expect(
      h.tasks.resume(OWNER, "conv-fix", {
        planHash: "f".repeat(64),
        sessionAlive: () => true,
      }),
    ).toBe(false);
    expect(
      h.tasks.resume(OWNER, "conv-fix", {
        planHash: hash,
        sessionAlive: () => false,
      }),
    ).toBe(false);
    expect(
      h.tasks.resume(OWNER, "conv-fix", {
        planHash: hash,
        sessionAlive: () => true,
      }),
    ).toBe(true);
    await h.tasks.settled("conv-fix");
    expect(h.seen).toHaveLength(2);
    expect(h.tasks.get(OWNER, "conv-fix")?.state).toBe("succeeded");
  });

  it("suspended tasks are capped per owner: the oldest beyond the cap ends cancelled", async () => {
    const hash = (await contextFor()).planHash;
    const h = fixHarness([], hash);
    const total = MAX_SUSPENDED_PER_USER + 1;
    for (let n = 0; n < total; n += 1) {
      expect(h.start(`conv-${String(n)}`).ok).toBe(true);
      h.alive.value = false;
      h.tasks.sweep();
      h.alive.value = true;
    }
    await Promise.resolve();
    expect(h.tasks.get(OWNER, "conv-0")?.state).toBe("cancelled");
    expect(h.tasks.get(OWNER, `conv-${String(total - 1)}`)?.state).toBe(
      "suspended",
    );
    expect(
      h.tasks.list(OWNER).filter((t) => t.state === "suspended"),
    ).toHaveLength(MAX_SUSPENDED_PER_USER);
  });

  it("cancel ends a suspended task, and control: cancel of an unknown task is refused", async () => {
    const hash = (await contextFor()).planHash;
    const h = fixHarness([(i) => i.emit(TEAM_ADMIN_HOLD)], hash);
    h.start();
    await h.tasks.settled("conv-fix");
    h.alive.value = false;
    h.tasks.sweep();
    expect(h.tasks.get(OWNER, "conv-fix")?.state).toBe("suspended");
    expect(await h.tasks.cancel(OWNER, "conv-fix")).toBe(true);
    expect(h.tasks.get(OWNER, "conv-fix")?.state).toBe("cancelled");
    expect(h.ended).toEqual([{ state: "cancelled" }]);
    expect(await h.tasks.cancel(OWNER, "conv-fix")).toBe(false);
    expect(await h.tasks.cancel(OWNER, "nope")).toBe(false);
  });

  it("resume of a task suspended on a team-admin hold starts the step with no held call", async () => {
    const hash = (await contextFor()).planHash;
    const h = fixHarness(
      [(i) => i.emit(TEAM_ADMIN_HOLD), () => undefined],
      hash,
    );
    h.start();
    await h.tasks.settled("conv-fix");
    expect(h.tasks.get(OWNER, "conv-fix")?.state).toBe("needs_approver");
    h.alive.value = false;
    h.tasks.sweep();
    h.alive.value = true;
    expect(
      h.tasks.resume(OWNER, "conv-fix", {
        planHash: hash,
        sessionAlive: () => true,
      }),
    ).toBe(true);
    await h.tasks.settled("conv-fix");
    expect(h.seen[1]?.resumed).toBe(true);
    expect(h.seen[1]?.held).toBeUndefined();
    expect(taskResumeMessage(h.seen[1] as TaskStep)).not.toMatch(
      /repo_promote/,
    );
    expect(h.tasks.get(OWNER, "conv-fix")?.state).toBe("succeeded");
  });

  it("control: a task with no fix still ends failed when its session key lapses", async () => {
    const tasks = new BackgroundTasks();
    const alive = { value: true };
    tasks.start({
      owner: OWNER,
      taskId: "plain",
      step: (i) => {
        i.emit(TEAM_ADMIN_HOLD);
        return Promise.resolve();
      },
      beginRun: () => ({ end: () => Promise.resolve() }),
      sessionAlive: () => alive.value,
    });
    await tasks.settled("plain");
    alive.value = false;
    tasks.sweep();
    expect(tasks.get(OWNER, "plain")?.state).toBe("failed");
    expect(
      tasks.resume(OWNER, "plain", {
        planHash: "a".repeat(64),
        sessionAlive: () => true,
      }),
    ).toBe(false);
  });
});
