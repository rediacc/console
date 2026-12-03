---
title: Guia de Configuração do Claude Code
description: Guia passo a passo para configurar o Claude Code na gestão autónoma da infraestrutura do Rediacc.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: pt
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

O Claude Code trabalha com o Rediacc através da CLI `rdc`. Um ficheiro do projeto indica-lhe de uma só vez os comandos e as regras, e a CLI reconhece o Claude Code como agente e aplica as [salvaguardas para agentes](/pt/docs/ai-agents-safety): as alterações sensíveis exigem `--current`, o `rdc config edit` é recusado e os repositórios grand permanecem fechados, a menos que uma pessoa o autorize.

## Configurar

1. Instale a CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Copie o [modelo AGENTS.md](/pt/docs/agents-md-template) para a raiz do projeto com o nome `CLAUDE.md`.
3. Inicie o Claude Code no diretório do projeto. Lê o `CLAUDE.md` ao arrancar e mantém-no como contexto.

Um `CLAUDE.md` mínimo precisa das operações comuns e de três regras:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Pré-autorizar comandos só de leitura

O Claude Code pede permissão antes de executar o `rdc`. Para dispensar o pedido nas verificações só de leitura, permita estes padrões nas definições do Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Deixe `rdc repo up` e `rdc repo delete` fora da lista, para que o Claude Code pergunte sempre.

## Tarefas de exemplo

Verificar uma máquina: peça o estado de `prod-1`. O Claude Code executa `rdc machine status prod-1 -o json` e lê a máquina, os repositórios, os contentores e os serviços.

Implementar um repositório:

1. Peça para implementar o `mail` em `prod-1`.
2. O Claude Code mostra uma pré-visualização com `rdc repo up mail@prod-1 --dry-run -o json`.
3. Depois da aprovação, executa `rdc repo up mail@prod-1 --yes`.

Diagnosticar um contentor com problemas:

1. O Claude Code lista o estado dos contentores com `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Lê os registos recentes com `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Sincronizar ficheiros: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` mostra uma pré-visualização, e o mesmo comando sem `--dry-run` faz a transferência.

## Dicas

- O Claude Code corre sem terminal, pelo que a saída já é JSON e o `-o json` é opcional.
- O `rdc --help-all` permite ao Claude Code descobrir todos os comandos.
- O `--fields` reduz o uso de contexto quando só interessam algumas chaves.
- Quando uma pré-condição falha, o Claude Code transmite ao utilizador o comando do campo `next.options[].run` do erro.

## Relacionado

- [Segurança dos Agentes de IA](/pt/docs/ai-agents-safety)
- [Configuração do servidor MCP](/pt/docs/ai-agents-mcp)
- [Referência da saída JSON](/pt/docs/ai-agents-json-output)
