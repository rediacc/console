/**
 * The rule for a person who wants an app (BP9 of agent/plans/PLAN-chat-app-installs.md): the tested packages come first,
 * and a model never writes the setup of an app itself. Without it a small model searched the docs and offered commands of
 * its own, also where a ready-made app would have fitted.
 */
export const BLUEPRINT_RULE =
  'For an app, or what one does (files, mail, website, code, uptime), also with a compose file, call blueprint_list first and offer the one that fits, else say none is ready-made. Never write a compose file, Dockerfile or docker command.';
