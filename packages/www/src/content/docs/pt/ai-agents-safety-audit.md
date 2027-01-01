---
title: Registo de Auditoria das Ações dos Agentes de IA
description: Leia e verifique o registo de auditoria local, à prova de adulteração, que regista cada alteração de configuração, recusa e revelação feita através do rdc.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: pt
sourceHash: "e4ad9668090b51c9"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Cada alteração da configuração, cada recusa e cada concessão de `--reveal` feita através do `rdc` escreve uma linha num registo de auditoria local. Cada linha contém o hash da linha anterior, pelo que editar ou apagar qualquer linha quebra a cadeia de todas as linhas seguintes. O registo nunca guarda valores secretos, o que o torna seguro para partilhar com um revisor de segurança ou anexar a um relatório de erro. A cadeia tem um limite: o registo é um ficheiro no computador onde o `rdc` corre, por isso quem controlar esse computador ainda pode substituir o ficheiro inteiro.

## O que uma linha regista

Cada linha é JSON com a hora, o autor (`human`, ou `agent` com os sinais que o identificaram), o comando, os caminhos de configuração tocados, o resultado e o hash da linha anterior. O resultado é `ok`, `refused` (com um motivo) ou `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

O registo fica no diretório de configuração do Rediacc do utilizador, é legível apenas por esse utilizador e roda aos 10 MB. Nas organizações que usam o armazenamento de configuração encriptado, o servidor guarda uma segunda cadeia por organização e por dia.

## Ler o registo

1. Liste as entradas recentes: `rdc config audit log --since 24h`.
2. Restrinja por caminho: `rdc config audit log --path '/credentials/*'`.
3. Mostre apenas as ações de agentes: `rdc config audit log --actor agent`.
4. Acompanhe as novas entradas em direto: `rdc config audit tail` (Ctrl+C interrompe).

## Verificar a cadeia

Execute `rdc config audit verify`. Indica que a cadeia está intacta ao longo de N entradas ou a primeira linha em que o ficheiro foi editado ou corrompido.

## O que o registo nunca contém

- Valores secretos em texto simples, frases-passe, tokens e chaves SSH.
- Os valores antigo e novo de uma verificação `--current` falhada. Só aparece o prefixo de 8 carateres do digest.

## Relacionado

- [Segurança dos Agentes de IA](/pt/docs/ai-agents-safety)
- [Segredos, redação e forks](/pt/docs/ai-agents-safety-secrets)
- [Modelo de segurança](/pt/docs/security-model)
