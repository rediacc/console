/**
 * The rule for a person who wants an app (BP9 of agent/plans/PLAN-chat-app-installs.md): the tested packages come first,
 * and a model never writes the setup of an app itself. Without it a small model searched the docs and offered commands of
 * its own, also where a ready-made app would have fitted.
 */
export const BLUEPRINT_RULE =
  "When the user wants an app or something an app does (files, mail, a website, code, watching a site), also when they bring a compose file, call blueprint_list first and offer the one that fits, in the user's words; if none fits, say there is no ready-made one. Never write a compose file, Dockerfile or docker command.";
