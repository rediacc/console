/**
 * The Cookie Policy's section on tools that need consent, cut to the tools of this build.
 *
 * The texts name every tool the website can use. A build shows only the ones it has switched on
 * (config/consent-tools.json); without any, the whole section is left out. It is the last of its group, so no
 * number changes. Everything outside it is written to be true in both states.
 */

interface Tool {
  name: string;
}

/** Drops from `sections` what these tools do not need. Returns a copy where something changes. */
export function withConfiguredTools<T extends Record<string, unknown>>(
  sections: T,
  all: readonly Tool[],
  configured: readonly Tool[]
): T {
  const group = sections.cookiesWeUse as
    | { subsections?: Record<string, { items?: string[] }> }
    | undefined;
  const { consentTools, ...others } = group?.subsections ?? {};
  if (!group || !consentTools) return sections;
  const on = new Set(configured.map((tool) => tool.name));
  const off = all.filter((tool) => !on.has(tool.name)).map((tool) => `<strong>${tool.name}<`);
  const items = (consentTools.items ?? []).filter((item) => !off.some((n) => item.includes(n)));
  const subsections =
    on.size > 0 ? { ...others, consentTools: { ...consentTools, items } } : others;
  return { ...sections, cookiesWeUse: { ...group, subsections } };
}
