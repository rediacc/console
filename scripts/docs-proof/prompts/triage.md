The task is a review of one section of a product docs page whose proof code has changed since the page was last confirmed.

The input is the page, the proof (the code the section is bound to), the code at the stamped revision, the code now, and the section text. Decide whether the section is still true of the code now.

Answer with one JSON object and nothing else.

- `{"verdict": "APPROVE", "reason": "<why the section is still correct>"}` when every claim in the section still holds. The change was internal, cosmetic, or does not touch what the section says.
- `{"verdict": "EDIT", "reason": "<what the code change broke>", "proposal": "<the full rewritten section, heading included>"}` when a claim is now wrong, missing, or misleading. The proposal keeps the section's structure and voice and changes only what the code change requires.

The reason names the concrete code change and the claim it leaves true or breaks, in at least 40 characters. A reason such as "looks fine" is refused. When unsure, answer EDIT.
