---
title: Modelo AGENTS.md para Assistentes de IA
description: Modelo para copiar e colar que configura o Claude Code, o Cursor e outros assistentes de programação com IA para trabalharem com a infraestrutura do Rediacc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: pt
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Os assistentes de programação com IA inventam opções do `rdc` que não existem e não conseguem associar o nome de um repositório a uma máquina sem perguntar. Um pequeno ficheiro de instruções resolve ambos os problemas. Cole o bloco abaixo no `CLAUDE.md` do projeto, no `.cursorrules` ou no ficheiro que a ferramenta ler.

## Modelo

```markdown
# Rediacc Infrastructure

Self-hosted platform. Each machine runs Docker-based repositories with encrypted, isolated environments.

## CLI Tool: rdc

Install: curl -fsSL https://www.rediacc.com/install.sh | bash

### Key Flags
- --output json (or -o json): machine-readable output
- --yes (or -y): skip confirmations
- --quiet (or -q): suppress informational output
- --fields name,status: limit output keys
- Output is JSON automatically when piped (no terminal)

### JSON Envelope
{"success": true, "command": "...", "data": ..., "errors": null, "warnings": [], "metrics": {"duration_ms": N}}
On error: success is false and errors holds {code, message, retryable, guidance}.
Relay errors[].next.options[].run to the user verbatim.

### Common Operations
rdc machine status <machine> -o json
rdc machine status <machine> --containers -o json
rdc machine health <machine> -o json
rdc repo up <repo>@<machine> --yes
rdc repo down <repo>@<machine> --yes
rdc term connect <repo>@<machine>
rdc term connect <machine> -c "command"
rdc repo sync upload <repo>@<machine> --local ./path
rdc repo sync download <repo>@<machine> --local ./path
rdc --help-all

### Rules
- Use --output json when parsing output
- Use --yes in automated workflows
- Use --dry-run before repo up, repo down and repo delete
- Never run rdc config edit; change one field with rdc config field set --current
- Change a grand (production) repository only when the human exported REDIACC_ALLOW_GRAND_REPO
```

## Personalizar

1. Substitua `<machine>` e `<repo>` por nomes reais.
2. Execute `rdc repo list` para listar os repositórios com as respetivas máquinas e GUIDs.
3. Execute `rdc machine status <machine>` para confirmar que uma máquina está acessível.
4. Execute `rdc --help-all` para ver todos os comandos.

## Onde cada ferramenta o lê

| Ferramenta | Ficheiro |
|---|---|
| Claude Code | `CLAUDE.md` na raiz do projeto |
| Cursor | `.cursorrules` na raiz do projeto |
| Cline | Prompt de sistema ou instruções do projeto |
| Windsurf | `.windsurfrules` na raiz do projeto |

## Relacionado

- [Configuração do Claude Code](/pt/docs/ai-agents-claude-code)
- [Referência da saída JSON](/pt/docs/ai-agents-json-output)
- [Segurança dos Agentes de IA](/pt/docs/ai-agents-safety)
