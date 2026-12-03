---
title: Referência da Saída JSON
description: Referência do envelope de saída JSON do rdc, dos campos de erro, das sugestões de próxima ação e da saída de simulação.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: pt
sourceHash: "5875edb26f7dbcfc"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Todos os comandos `rdc` podem imprimir o resultado como um único envelope JSON, para que um script ou um agente de IA analise uma estrutura fixa em vez de texto. A saída passa a JSON por si só quando o `rdc` corre sem terminal (em pipe, numa subshell ou lançado por um agente). Acrescente `--output json` (ou `-o json`) para o forçar.

## Envelope

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `success` | boolean | Se o comando terminou com êxito |
| `command` | string | Caminho completo do comando, como `repo up` |
| `data` | object, array ou null | Conteúdo em caso de êxito, `null` em caso de erro |
| `errors` | array ou null | Objetos de erro em caso de falha, `null` em caso de êxito |
| `warnings` | string[] | Avisos não fatais |
| `metrics` | object | Metadados de execução, como `duration_ms` |

Para reduzir o consumo de tokens, limite o conteúdo às chaves escolhidas com `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Erros

Um comando que falha devolve `success: false`, `data: null` e um ou mais objetos de erro.

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `code` | string | Código estável e legível por máquina, como `NOT_FOUND` |
| `message` | string | Descrição legível por pessoas |
| `retryable` | boolean | Se o mesmo comando pode ter êxito numa nova tentativa |
| `guidance` | string | Sugestão em texto livre (legado; prefira `next`) |
| `next` | object | Sugestão estruturada da próxima ação, presente apenas nos erros com recuperação definida |

Só `NETWORK_ERROR`, `RATE_LIMITED` e `API_ERROR` admitem nova tentativa. Os erros de autenticação, de não encontrado e de argumento inválido exigem primeiro uma correção.

### Sugestões estruturadas da próxima ação

Em erros como `PRECONDITION_MISMATCH`, o `next` lista os comandos exatos a propor ao utilizador. Um agente transmite o `next.options[].run` tal como está e nunca inventa um comando próprio.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Re-read current digest, then retry with --current",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

O `next.summary` é uma decisão numa linha, o `next.options[]` contém as alternativas, e cada opção tem uma `description` e um comando `run`.

### Sugestão de falha e feedback

Depois de um comando falhado (qualquer saída diferente de zero, exceto um erro de utilização), o `rdc` imprime `Unexpected? rdc feedback report --last` no stderr. Na saída JSON, a mesma indicação junta-se ao `next.options[]`. A sugestão não aparece em erros de utilização nem em comandos `rdc feedback` falhados. Definir `REDIACC_FEEDBACK_HINT=0` desativa-a.

O `rdc feedback report` imprime exatamente o que seria enviado. Nada é enviado até ser passado `--yes` ou uma pessoa confirmar.

## Simulação

Estes comandos aceitam `--dry-run` e indicam o que aconteceria com `"dryRun": true` em `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` e `repo sync download`. Os outros comandos que o aceitam estão listados em `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Analisar o envelope

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## Relacionado

- [Segurança dos Agentes de IA](/pt/docs/ai-agents-safety)
- [Modelo AGENTS.md](/pt/docs/agents-md-template)
- [Configuração do servidor MCP](/pt/docs/ai-agents-mcp)
