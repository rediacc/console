---
title: "Troubleshooting"
description: "Fixes for common SSH, setup, repository, service, Docker and terminal problems, and how to contact support."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: en
---

# Troubleshooting

Most problems show up in one of a few places: the SSH connection, machine setup, a repository's services or its Docker daemon. Start with `rdc doctor`, which checks the CLI, the Rediacc agent, Docker and the active config and exits `0`, `1` (warnings) or `2` (errors).

## SSH connection fails

1. Test the connection with `rdc term connect server-1 -c "hostname"`. It verifies DNS, the SSH port and key authentication in one step.
2. Confirm the address, user and port with `rdc machine list`.
3. Connect by hand with `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` to separate a CLI problem from a network one.
4. Refresh host keys with `rdc machine scan-keys server-1`.

## Host key mismatch

A reinstalled server or changed SSH keys produces "host key verification failed". Fetch the fresh keys, which updates the config:

```bash
rdc machine scan-keys server-1
```

## Machine setup fails

- The SSH user needs passwordless `sudo`.
- The server needs free disk space.
- Rerun with `--debug` for verbose output: `rdc machine setup server-1 --debug`.

Distribution-specific causes (SELinux, AppArmor, package managers, a missing kernel module) are in [Troubleshooting: distributions](/en/docs/troubleshooting-distributions).

## Repository creation fails

- Confirm machine setup completed, so the datastore exists.
- Check free disk space.
- Run setup again to reinstall the Rediacc agent if it is missing.

## Services fail to start

1. Check that the Rediaccfile is valid Bash.
2. Check that it calls `renet compose --`, not `docker compose` ([Services](/en/docs/services)).
3. Check that the images can be pulled, for example with `renet compose -- pull` in `up()`.
4. Read the container logs:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Permission denied

- Repository operations run through `sudo` on the server, so the SSH user must be allowed to use it.
- Check the datastore directory permissions.

## Docker problems

Containers on the host's Docker instead of the repository's, no network inside `docker run`, and a daemon that fails after a Rediacc agent upgrade are covered in [Troubleshooting: Docker](/en/docs/troubleshooting-docker).

## VS Code permission errors

An error such as `scp: ... Permission denied` on `rdc vscode connect` comes from files left by a session on an older Rediacc agent version. Current versions repair ownership on connect. If the error persists, [restart the repository daemon](/en/docs/troubleshooting-docker) and connect again.

## Terminal does not open

- Run commands inline with `rdc term connect server-1 -c "ls -la"`.
- Add `--external` to force a separate terminal window.
- On Linux, install `gnome-terminal`, `xterm` or another terminal emulator.

## Contact support

When these fixes do not help, the Support page in the portal (`/account/support`) sends a message to the Rediacc team. Replies are expected within 48 hours.

1. Run `rdc doctor` and keep its output.
2. Choose a subject: General Inquiry, Technical Support, Partnership, Disaster Recovery or Other.
3. Describe the problem with the command, the error text and the machine involved.
4. Select **Send Message**.

## Related

- [Monitoring](/en/docs/monitoring)
- [Troubleshooting: Docker](/en/docs/troubleshooting-docker)
- [Services](/en/docs/services)
- [Requirements](/en/docs/requirements)
