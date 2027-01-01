"""Withdrawing a company's consent to Rediacc AI on its own server, because the company asked us to.

    ./run.sh enterprise ai-consent <company> --withdraw --asked-by <who> --reason <text> --by <who> --bao-path enterprise/<company>

WHY. A company may write to us instead of withdrawing in the portal. On our shared servers a root user then does it on the admin page of the organization. No root user exists on a company's server, so this command does it with the server's own API key, as `enterprise credits` does. No email goes out about it: whoever withdraws answers the person who asked.

ONLY WITHDRAWN. Nobody gives a consent for a company: its owner or administrator accepts in the portal, and may do so again afterwards. The credits stay until they expire.

THE RECORD is on the company's server, in the record of the consent and in its audit log, with who asked and why. The `audit` table of the company's control database says the same and who of us did it. One row goes in before the call and one after it says how it ended, so a run that dies in between is seen. The same command may be given again: the server answers when the consent ended. `--reason` and `--asked-by` can be read by the company in its audit log, so nothing internal goes in there.

A suspended company is not refused here.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from rediacc_ci.enterprise import ai_credits, onboarding

if TYPE_CHECKING:
    from rediacc_ci.enterprise import lifecycle

WITHDRAW_PATH = onboarding.SUBSCRIPTIONS_PATH + "ai-consent/withdraw"
ASKED, WITHDRAWN = "ai-consent-withdraw-asked", "ai-consent-withdrawn"
# No consent stood when the server was asked: the company never gave one, or it had ended before.
NONE = "ai-consent-none"
# What the server takes (private/account/src/routes/root-ai-consent.ts `withdrawalRequest`).
LIMITS = {"asked-by": (3, 200), "reason": (3, 500)}


def _said(name: str, value: str) -> str:
    text = " ".join(value.split())
    least, most = LIMITS[name]
    if not least <= len(text) <= most:
        raise ai_credits.CreditsError("--%s takes %d to %d characters" % (name, least, most))
    return text


def withdraw(
    ctx: lifecycle.Context,
    company: lifecycle.Target,
    asked_by: str,
    reason: str,
    by: str,
    *,
    post: Any = onboarding.account_post,
) -> str:
    """Withdraw the consent on the company's server and record it; the line to print."""
    detail = {"asked_by": _said("asked-by", asked_by), "reason": _said("reason", reason)}
    if not by.strip():
        raise ai_credits.CreditsError("--by names who of us withdraws it; it stays in our registry")
    key = ai_credits._server_key(ctx, company)
    ai_credits._record(ctx, company, ASKED, by, detail)
    status, answer = ai_credits._call(
        company,
        key,
        WITHDRAW_PATH,
        {"askedBy": detail["asked_by"], "reason": detail["reason"]},
        post,
    )
    if status != 200 or not isinstance(answer.get("withdrawn"), bool):
        raise ai_credits.CreditsError(
            "company %s: the withdrawal is not confirmed (%s); the same command can be run again"
            % (company.id, ai_credits._said(status, answer))
        )
    ended = answer.get("endedAt")
    if not answer["withdrawn"]:
        ai_credits._record(ctx, company, NONE, by, {**detail, "ended_at": ended})
        when = "the last one ended on %s" % ended if ended else "it never gave one"
        return "company %s: no consent to Rediacc AI stands; %s" % (company.id, when)
    ai_credits._record(ctx, company, WITHDRAWN, by, {**detail, "ended_at": ended})
    return (
        "company %s: the consent to Rediacc AI is withdrawn, and its server refuses every call; the credits stay. No email went out: answer %s"
        % (company.id, detail["asked_by"])
    )
