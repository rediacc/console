# AGENTS.md — Rediacc CLI (`rdc`)

> Self-hosted infrastructure platform with encrypted repositories, container isolation, and automated disaster recovery.

## Tool

- **CLI**: `rdc` (not `rediacc`)
- **Install**: `curl -fsSL https://www.rediacc.com/install.sh | bash`
- **MCP Server**: `rdc mcp serve` (stdio transport)

## MCP Configuration

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

With a named config:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve", "--config", "production"]
    }
  }
}
```

## Key Flags

- `--output json` (`-o json`) — machine-readable JSON output
- `--yes` (`-y`) — skip interactive confirmations
- `--quiet` (`-q`) — suppress informational output
- `--fields name,status` — limit output fields
- `--dry-run` — preview destructive operations without executing
- Auto-JSON: output defaults to JSON when piped (non-TTY)

## JSON Envelope

All JSON output uses a consistent envelope:

```json
{"success": true, "command": "...", "data": ..., "errors": null, "warnings": [], "metrics": {"duration_ms": N}}
```

## Common Commands

```bash
rdc machine query --name <machine> -o json       # Machine status and resources
rdc machine containers --name <machine> -o json         # List Docker containers
rdc machine services --name <machine> -o json           # List systemd services
rdc machine repos --name <machine> -o json              # List deployed repositories
rdc machine health --name <machine> -o json             # Health check
rdc repo up --name <repo> -m <machine> --yes     # Deploy a repository
rdc repo down --name <repo> -m <machine> --yes   # Stop a repository
rdc term connect <machine> -c "command"       # Run command via SSH
rdc repo sync upload -m <machine> -r <repo>    # Upload files
rdc repo sync download -m <machine> -r <repo>  # Download files
rdc --help-all                            # List all commands (for discovery)
```

## Security

Every connection into a repository (terminal, VS Code, file sync) is confined to that repository on the server:
- **Own SSH key**: each repository has its own key, and the server applies the limits to every session of that key
- **Own files only**: a session cannot read or change the files of another repository, and it cannot change the system files of the machine
- **Own home and temporary files**: nothing a session writes there reaches the machine or another repository
- **Own Docker**: `docker` in a session talks to the Docker of that repository only

## Terminology

- Say "local adapter", never "local mode" or "modes"
- "Repository" = isolated application with its own Docker daemon and encrypted storage
- The CLI tool is `rdc`, not `rediacc`

## Documentation

- [Full docs](https://www.rediacc.com/llms.txt)
- [AI agent integration guide](https://www.rediacc.com/en/docs/ai-agents-overview)
- [MCP setup guide](https://www.rediacc.com/en/docs/ai-agents-mcp)
- [JSON output reference](https://www.rediacc.com/en/docs/ai-agents-json-output)
