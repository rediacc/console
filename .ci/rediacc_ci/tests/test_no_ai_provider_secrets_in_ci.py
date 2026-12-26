"""No CI test job receives an AI provider secret (ruling C42, PLAN-console-ai-providers.md AP13).

CI runs on every push, so a real provider key in a test job spends money on each run; every CI test answers from the scripted provider in packages/shared/src/ai/scripted/ instead.

A job receives a secret through a `secrets.<NAME>` expression, a name in the `secrets:` input of the bws-secrets action, an env key, or a `bws_env exec --profile <p>` whose consumer in .ci/config/secret-supply.json names it. A job receiving an AI provider secret is refused unless it is one of the named OPERATIONAL jobs (workflow file and job id) and runs no test command. The PR review, the watchdog classifier and the docs-proof triage (one model call per stale proof section) call a model because calling one is their job, not to test anything; a `cd-*` deploy job only pushes a secret to a Worker (the read-only AI_GATEWAY_LOGS_TOKEN of the nightly credit reconcile, the AI_GATEWAY_TOKEN of a proxy), which spends nothing per run (operator ruling ASKED:2026-11-26T07:34Z).

A DISPATCH_ONLY job runs on pull_request too, so its admission is checked, not described (review d647e218.2): every step that fetches its AI secret (a bws-secrets step naming one, a `secrets.<NAME>` expression of one, or a `bws_env exec --profile <p>` whose consumer names one) carries an `if:` whose top-level `&&` conjuncts include `github.event_name == 'workflow_dispatch'` and `github.repository == '<REPOSITORY>'`, with no `||` beside them; any other step may read the key only from the `env.<NAME>` a guarded fetch wrote. A denylist such as `github.event_name != 'pull_request'` is refused, because a trigger added later (push, schedule, pull_request_target) would pass it.
"""

from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING

import yaml

from rediacc_ci import paths
from rediacc_ci.well_known import GH_REPO

if TYPE_CHECKING:
    from pathlib import Path

WORKFLOWS = paths.from_root(".github", "workflows")
SECRET_SUPPLY = paths.from_root(".ci", "config", "secret-supply.json")

#: A secret or env name that carries an AI provider credential, matched as whole underscore-separated words.
AI_SECRET = re.compile(
    r"(?:^|_)(?:ANTHROPIC|OPENAI|AI_GATEWAY|CLAUDE_CODE_OAUTH|GEMINI|GOOGLE_GENERATIVE_AI|MISTRAL"
    r"|DEEPSEEK|OPENROUTER|VERCEL_AI|LITELLM|PORTKEY|CF_AIG|GROQ|XAI)(?:_|$)",
    re.IGNORECASE,
)

#: The jobs that may receive an AI provider secret, by (workflow file, job id): a new one is a decision, so it is named here rather than admitted by a filename prefix.
OPERATIONAL = frozenset(
    {
        ("cd-deploy-account.yml", "deploy"),
        ("cd-enterprise-release.yml", "release"),
        ("ops-claude-review.yml", "review"),
        ("ops-watchdog-monitor.yml", "monitor"),
        ("quality-docs-proof.yml", "docs-proof"),
    }
)

#: The OPERATIONAL jobs whose workflow also runs on pull_request: admitted only while every AI-secret fetch is guarded to a maintainer's dispatch on this repository.
DISPATCH_ONLY = frozenset({("quality-docs-proof.yml", "docs-proof")})
REPOSITORY = GH_REPO
DISPATCH_GUARD = (
    "github.event_name == 'workflow_dispatch'",
    "github.repository == '%s'" % REPOSITORY,
)
ENV_REF = re.compile(r"^\$\{\{\s*env\.([A-Za-z0-9_]+)\s*\}\}$")

#: A run line that executes a test suite or the gate set.
TEST_COMMAND = re.compile(
    r"\b(?:vitest|pytest|playwright|npm (?:run )?test|npm run ci\b|ci:quick|run-account-e2e|go test)"
)

#: `secrets.NAME` and the bracket forms `secrets['NAME']` and `secrets["NAME"]` (a JSON-dumped job escapes the double quote, hence the optional backslash).
SECRETS_EXPR = re.compile(r"""secrets(?:\.|\[\s*\\?['"])([A-Za-z0-9_]+)""")
PROFILE_ARG = re.compile(r"--profile[ =]+([A-Za-z0-9_.-]+)")


def _consumer_names() -> dict[str, set[str]]:
    consumers = json.loads(SECRET_SUPPLY.read_text(encoding="utf-8"))["consumers"]
    names: dict[str, set[str]] = {}
    for profile, spec in consumers.items():
        entries = [*spec.get("required", []), *spec.get("optional", [])]
        names[profile] = {part.strip() for entry in entries for part in entry.split(">")}
    return names


def _bws_names(step: dict) -> set[str]:
    if "bws-secrets" not in str(step.get("uses", "")):
        return set()
    listed = str((step.get("with") or {}).get("secrets", ""))
    return {
        part.strip() for line in listed.splitlines() for part in line.split(">") if part.strip()
    }


def received_secrets(workflow: dict, job: dict, consumers: dict[str, set[str]]) -> set[str]:
    """Every secret or env name a job can read."""
    text = json.dumps(job, default=str)
    names = set(SECRETS_EXPR.findall(text))
    names |= set((workflow.get("env") or {}).keys())
    names |= set((job.get("env") or {}).keys())
    for step in job.get("steps") or []:
        names |= set((step.get("env") or {}).keys())
        names |= _bws_names(step)
    for profile in PROFILE_ARG.findall(text):
        names |= consumers.get(profile, set())
    return names


def runs_tests(job: dict) -> bool:
    return any(TEST_COMMAND.search(str(step.get("run", ""))) for step in job.get("steps") or [])


def _conjuncts(condition: object) -> list[str] | None:
    """The top-level `&&` terms of an `if:` with whitespace and quotes normalized, or None when it holds an `||`."""
    text = str(condition or "").strip()
    if text.startswith("${{") and text.endswith("}}"):
        text = text[3:-2]
    if "||" in text:
        return None
    return [re.sub(r"\s+", " ", term.strip()).replace('"', "'") for term in text.split("&&")]


def _guarded(condition: object) -> bool:
    terms = _conjuncts(condition)
    return terms is not None and all(want in terms for want in DISPATCH_GUARD)


def dispatch_gaps(job: dict, consumers: dict[str, set[str]] | None = None) -> list[str]:
    """Why a DISPATCH_ONLY job could receive its AI secret on a trigger other than a dispatch on REPOSITORY; empty when it cannot."""
    gaps: list[str] = []
    job_guarded = _guarded(job.get("if"))
    outside = {k: v for k, v in job.items() if k != "steps"}
    if not job_guarded:
        found = set(SECRETS_EXPR.findall(json.dumps(outside, default=str)))
        gaps.extend("job-level secrets.%s" % n for n in sorted(found) if AI_SECRET.search(n))
    fetched: set[str] = set()
    steps = job.get("steps") or []
    for i, step in enumerate(steps):
        label = step.get("name") or step.get("uses") or "step %d" % i
        text = json.dumps(step, default=str)
        read = _bws_names(step) | set(SECRETS_EXPR.findall(text))
        for profile in PROFILE_ARG.findall(text):
            read |= (consumers or {}).get(profile, set())
        names = {n for n in read if AI_SECRET.search(n)}
        if not names:
            continue
        if job_guarded or _guarded(step.get("if")):
            fetched |= names
        else:
            gaps.append(
                "%s fetches %s without the dispatch guard" % (label, ", ".join(sorted(names)))
            )
    for i, step in enumerate(steps):
        label = step.get("name") or step.get("uses") or "step %d" % i
        for key, value in (step.get("env") or {}).items():
            if not AI_SECRET.search(key):
                continue
            ref = ENV_REF.match(str(value).strip())
            if ref is None or ref.group(1) not in fetched:
                gaps.append("%s reads %s from %s, not a guarded fetch" % (label, key, value))
    if not job_guarded:
        gaps.extend("job env %s" % key for key in job.get("env") or {} if AI_SECRET.search(key))
    return gaps


def violations(name: str, workflow: dict, consumers: dict[str, set[str]]) -> list[str]:
    found = []
    for job_id, job in (workflow.get("jobs") or {}).items():
        if not isinstance(job, dict):
            continue
        ai = sorted(n for n in received_secrets(workflow, job, consumers) if AI_SECRET.search(n))
        if not ai:
            continue
        operational = (name, job_id) in OPERATIONAL and not runs_tests(job)
        if not operational:
            found.append("%s job %s receives %s" % (name, job_id, ", ".join(ai)))
        elif (name, job_id) in DISPATCH_ONLY:
            found.extend(
                "%s job %s: %s" % (name, job_id, gap) for gap in dispatch_gaps(job, consumers)
            )
    return found


def _load(path: Path) -> dict:
    loaded = yaml.safe_load(path.read_text(encoding="utf-8"))
    assert isinstance(loaded, dict), "%s does not parse to a mapping" % path
    return loaded


def test_no_ci_test_job_receives_an_ai_provider_secret() -> None:
    files = sorted(WORKFLOWS.glob("*.yml")) + sorted(WORKFLOWS.glob("*.yaml"))
    assert len(files) > 10, "found only %d workflow files under %s" % (len(files), WORKFLOWS)
    consumers = _consumer_names()
    found = [v for path in files for v in violations(path.name, _load(path), consumers)]
    assert found == [], "AI provider secrets reach CI jobs (C42 refuses it):\n" + "\n".join(found)


CONTROL = """
name: control
on: push
jobs:
  unit:
    runs-on: ubuntu-latest
    steps:
      - run: npx vitest run
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
"""


def test_control_a_job_passed_anthropic_api_key_is_red() -> None:
    found = violations("ci-control.yml", yaml.safe_load(CONTROL), {})
    assert found == ["ci-control.yml job unit receives ANTHROPIC_API_KEY"]


def test_control_each_route_a_secret_takes_is_seen() -> None:
    consumers = {"ai-profile": {"OPENAI_API_KEY"}}
    workflow = yaml.safe_load(
        """
jobs:
  by-bws:
    steps:
      - uses: ./.github/actions/bws-secrets
        with:
          secrets: |
            AI_GATEWAY_TOKEN > BWS_GW
  by-profile:
    steps:
      - run: python3 -m rediacc_ci.core.bws_env exec --profile ai-profile -- true
  by-expression:
    steps:
      - run: echo "${{ secrets.DEEPSEEK_KEY }}"
"""
    )
    assert violations("ct-control.yml", workflow, consumers) == [
        "ct-control.yml job by-bws receives AI_GATEWAY_TOKEN",
        "ct-control.yml job by-profile receives OPENAI_API_KEY",
        "ct-control.yml job by-expression receives DEEPSEEK_KEY",
    ]


def test_an_operational_job_that_runs_tests_is_not_operational() -> None:
    workflow = yaml.safe_load(CONTROL)
    workflow["jobs"]["review"] = workflow["jobs"].pop("unit")
    assert violations("ops-claude-review.yml", workflow, {}) == [
        "ops-claude-review.yml job review receives ANTHROPIC_API_KEY"
    ]
    workflow["jobs"]["review"]["steps"][0]["run"] = "node classify.js"
    assert violations("ops-claude-review.yml", workflow, {}) == []


def test_a_new_ops_or_cd_job_with_an_ai_key_and_no_tests_is_refused() -> None:
    """Review c4748a9f.3: the exemption names its jobs; an ops-* or cd-* filename prefix alone admits nothing."""
    workflow = yaml.safe_load(CONTROL)
    workflow["jobs"]["unit"]["steps"][0]["run"] = "node push-secrets.js"
    for name in ("ops-new-thing.yml", "cd-new-thing.yml", "cd-deploy-account.yml"):
        assert violations(name, workflow, {}) == [f"{name} job unit receives ANTHROPIC_API_KEY"]
    workflow["jobs"]["deploy"] = workflow["jobs"].pop("unit")
    assert violations("cd-deploy-account.yml", workflow, {}) == []


def test_control_bracket_syntax_and_lowercase_names_are_seen() -> None:
    """Review c4748a9f.1 and c4748a9f.2: a secret named through `secrets['X']` or in lowercase is still a received AI secret."""
    for expr in (
        "${{ secrets['ANTHROPIC_API_KEY'] }}",
        '${{ secrets["ANTHROPIC_API_KEY"] }}',
        "${{ secrets[ 'ANTHROPIC_API_KEY' ] }}",
        "${{ secrets.ANTHROPIC_API_KEY }}",
    ):
        workflow = {"jobs": {"unit": {"steps": [{"run": "npx vitest run", "with": {"k": expr}}]}}}
        assert violations("ci-x.yml", workflow, {}) == [
            "ci-x.yml job unit receives ANTHROPIC_API_KEY"
        ], expr
    lower = {"jobs": {"unit": {"steps": [{"run": "npx vitest run", "env": {"openai_key": "x"}}]}}}
    assert violations("ci-x.yml", lower, {}) == ["ci-x.yml job unit receives openai_key"]
    assert AI_SECRET.search("anthropic_api_key")


def test_names_that_only_resemble_a_provider_pass() -> None:
    for name in ("CLOUDFLARE_API_TOKEN", "BWS_ACCESS_TOKEN", "MAXAI_FLAG", "OPENAIRE"):
        assert not AI_SECRET.search(name), name


def _job(extra: str, workflow_file: str = "ci-control.yml", job_id: str = "unit") -> list[str]:
    text = "name: c\non: push\njobs:\n  %s:\n    runs-on: ubuntu-latest\n    steps:\n%s\n" % (
        job_id,
        extra,
    )
    return violations(workflow_file, yaml.safe_load(text), {})


def test_control_the_bracket_and_lowercase_spellings_are_red() -> None:
    """c4748a9f.1 and .2: `secrets['NAME']` and a lowercase name receive the key as surely as the dotted upper-case form."""
    bracket = "      - run: echo\n        with:\n          k: ${{ secrets['ANTHROPIC_API_KEY'] }}"
    assert _job(bracket) == ["ci-control.yml job unit receives ANTHROPIC_API_KEY"]
    lower = "      - run: echo\n        env:\n          openai_key: x"
    assert _job(lower) == ["ci-control.yml job unit receives openai_key"]
    assert _job("      - run: echo\n        env:\n          PATH_KEY: x") == []


def test_control_an_unnamed_ops_job_or_an_operational_job_running_tests_is_red() -> None:
    """c4748a9f.3: the exemption is the named (file, job) pairs with no test command, not any ops-* workflow."""
    step = "      - run: echo\n        env:\n          ANTHROPIC_API_KEY: x"
    assert _job(step, "ops-new-thing.yml", "job") != []
    assert _job(step, "ops-claude-review.yml", "review") == []
    tested = step + "\n      - run: npx vitest run"
    assert _job(tested, "ops-claude-review.yml", "review") != []


DISPATCH_JOB = """
on:
  pull_request:
  workflow_dispatch:
jobs:
  docs-proof:
    runs-on: ubuntu-latest
    steps:
      - name: Fetch
        if: ${{ !cancelled() && steps.setup.outcome == 'success' && %s }}
        uses: ./.github/actions/bws-secrets
        with:
          access-token: ${{ secrets.BWS_ACCESS_TOKEN }}
          secrets: |
            ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN > BWS_ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN
      - name: Triage
        env:
          CLAUDE_CODE_OAUTH_TOKEN: ${{ env.BWS_ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN }}
        run: npx tsx scripts/docs-proof/cli.ts --triage
"""
GUARD = f"github.event_name == 'workflow_dispatch' && github.repository == '{REPOSITORY}'"


def _dispatch(condition: str) -> list[str]:
    return violations("quality-docs-proof.yml", yaml.safe_load(DISPATCH_JOB % condition), {})


def test_the_live_docs_proof_fetch_carries_the_dispatch_guard() -> None:
    """Review d647e218.2: the admission of quality-docs-proof.yml docs-proof rests on its parsed fetch condition, not on prose."""
    workflow = _load(WORKFLOWS / "quality-docs-proof.yml")
    job = workflow["jobs"]["docs-proof"]
    assert dispatch_gaps(job, _consumer_names()) == []
    # The job also fetches the GitHub App key its submodule checkout needs; only the fetch naming an AI secret is guarded.
    fetch = [s for s in job["steps"] if any(AI_SECRET.search(n) for n in _bws_names(s))]
    assert len(fetch) == 1, fetch
    assert _guarded(fetch[0].get("if")), fetch


def test_control_a_dispatch_only_job_with_the_guard_is_green() -> None:
    assert _dispatch(GUARD) == []
    assert (
        _dispatch(
            f'github.repository == "{REPOSITORY}" && github.event_name == "workflow_dispatch"'
        )
        == []
    )


def test_control_a_denylist_or_partial_guard_is_red() -> None:
    """The shape d647e218 admitted on prose (`!= 'pull_request'`) passes a push, schedule or pull_request_target trigger, so it is refused."""
    for condition in (
        "github.event_name != 'pull_request'",
        "github.event_name == 'workflow_dispatch'",
        f"github.repository == '{REPOSITORY}'",
        f"github.event_name == 'workflow_dispatch' || github.repository == '{REPOSITORY}'",
        "true",
    ):
        assert _dispatch(condition) == [
            (
                "quality-docs-proof.yml job docs-proof: Fetch fetches ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN, "
                "BWS_ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN without the dispatch guard"
            ),
            (
                "quality-docs-proof.yml job docs-proof: Triage reads CLAUDE_CODE_OAUTH_TOKEN from "
                "${{ env.BWS_ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN }}, not a guarded fetch"
            ),
        ], condition


def test_control_a_direct_secret_read_beside_the_guarded_fetch_is_red() -> None:
    workflow = yaml.safe_load(DISPATCH_JOB % GUARD)
    workflow["jobs"]["docs-proof"]["steps"][1]["env"]["CLAUDE_CODE_OAUTH_TOKEN"] = (
        "${{ secrets.ANTHROPIC_API_KEY }}"
    )
    assert violations("quality-docs-proof.yml", workflow, {}) == [
        "quality-docs-proof.yml job docs-proof: Triage fetches ANTHROPIC_API_KEY without the dispatch guard",
        "quality-docs-proof.yml job docs-proof: Triage reads CLAUDE_CODE_OAUTH_TOKEN from ${{ secrets.ANTHROPIC_API_KEY }}, not a guarded fetch",
    ]


def test_control_an_unguarded_profile_fetch_or_a_non_ai_env_name_is_red() -> None:
    """Review 3827b4d8.1 and .2: a `bws_env exec --profile` step and a non-AI env key holding `secrets.<AI>` are fetches too."""
    consumers = {"ai-profile": {"OPENAI_API_KEY"}}
    workflow = yaml.safe_load(DISPATCH_JOB % GUARD)
    steps = workflow["jobs"]["docs-proof"]["steps"]
    steps.append(
        {
            "name": "Profile",
            "run": "python3 -m rediacc_ci.core.bws_env exec --profile ai-profile -- true",
        }
    )
    assert violations("quality-docs-proof.yml", workflow, consumers) == [
        "quality-docs-proof.yml job docs-proof: Profile fetches OPENAI_API_KEY without the dispatch guard"
    ]
    steps[-1]["if"] = "${{ %s }}" % GUARD
    assert violations("quality-docs-proof.yml", workflow, consumers) == []
    steps.append(
        {"name": "Alias", "run": "true", "env": {"MY_KEY": "${{ secrets.ANTHROPIC_API_KEY }}"}}
    )
    assert violations("quality-docs-proof.yml", workflow, consumers) == [
        "quality-docs-proof.yml job docs-proof: Alias fetches ANTHROPIC_API_KEY without the dispatch guard"
    ]
