---
title: "Monitorização: Reparação"
description: "Aplique as correções seguras para as deteções de saúde de máquinas e repositórios, defina uma janela de manutenção e resolva colisões de desafios ACME."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: pt
sourceHash: "c839e2225723c3cc"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Monitorização: reparação

O `rdc machine health` apenas reporta. O `rdc machine repair` atua sobre as deteções que têm uma correção segura e volta a verificar a máquina. Cada correção confirma primeiro que a deteção ainda existe, pelo que uma segunda execução não encontra nada a fazer.

## Executar uma reparação

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Execute com `--dry-run` para listar o que correria.
2. Execute sem ele para aplicar as correções permitidas por omissão.
3. Leia a nova verificação no fim. O código de saída é `0` quando não resta nada, `1` quando restam avisos ou itens só para o operador e `2` quando resta uma deteção de erro ou crítica ou uma correção falhou. A reparação nunca termina com `3`.

Cada ação é escrita no journal da máquina sob a etiqueta `rediacc-repair` e listada no array `actions` de `--output json`.

## Classes de correção

| Classe | Comportamento |
|---|---|
| `auto-safe` | Corre por omissão |
| `auto-with-backup` | Só corre com `--with-backup`, depois de um snapshot bem-sucedido; um snapshot falhado cancela a correção |
| `operator-only` | Nunca corre. O comando imprime o que executar à mão |

Tudo o que elimina dados com nome ou gasta dinheiro é `operator-only`.

| Deteção | Correção |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim e depois limpeza de contentores parados, volumes soltos e imagens não usadas |
| `container.unhealthy`, `container.restart-loop` | Reiniciar o contentor |
| Um serviço do Rediacc ainda executa uma versão substituída (o código termina em `.binary.replaced`) | Reiniciar os serviços do repositório afetados (apenas na janela de manutenção) |
| `cert.expiry.near` | Reiniciar o proxy para que tente de novo a renovação |
| `acme.challenge.cname-shared` | Acrescentar um registo âncora ACME (abaixo) |
| `repo.health.warning`, `repo.health.error` | Executar o `repair()` do repositório |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Impresso como comando a executar |

As deteções sem correção, como falhas SMART, temperatura, memória e uma verificação de backup falhada, são apenas reportadas. A limpeza nunca toca nas pastas pessoais de utilizadores do Hub.

## Janela de manutenção

Algumas correções só correm dentro da janela de manutenção da máquina, escrita `HH:MM-HH:MM` em UTC (pode atravessar a meia-noite). Uma máquina sem janela nunca as executa por si.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

O `--window-override` executa à mão as correções que só correm na janela.

## Reparação de repositórios

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

O comando executa as funções `repair()` que um Rediaccfile declara ([Serviços](/pt/docs/services)), com as mesmas classes. Um `repair()` sem declaração é `operator-only` e só corre depois de uma confirmação ou com `--yes`. A saúde é verificada de novo depois, e o código de saída segue o nível final: `0` ok ou sem verificação, `1` aviso, `2` erro ou uma reparação falhada.

## Colisões de desafios ACME

Um registo DNS wildcard que seja um CNAME faz com que todos os nomes `_acme-challenge.<host>` o sigam, pelo que as renovações de certificados colidem. A correção acrescenta um registo TXT com o valor `rediacc-acme-anchor` em cada nome em colisão, usando o token Cloudflare do proxy, e reinicia depois o proxy. Os registos existentes nunca são alterados. Corre também durante `rdc machine infra push`.

Para uma delegação deliberada, como o `_acme-challenge.mail.example.com` a apontar para outra zona, liste o nome do certificado em `ACME_DELEGATED_NAMES` no `config.env` do proxy. Os nomes listados nunca são ancorados nem reportados. Sem um token Cloudflare utilizável, uma delegação deixa a deteção como `operator-only`. Quando a verificação não consegue resolver um nome, reporta `acme.challenge.unknown` como aviso.

## Relacionado

- [Monitorização](/pt/docs/monitoring)
- [Serviços](/pt/docs/services)
- [Repositórios](/pt/docs/repositories)
