---
title: Estrutura da Configuração
description: O ficheiro de configuração da CLI, o que contém cada secção e como o editar em segurança
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: pt
sourceHash: "498de775a1d24bed"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# Estrutura da configuração

Cada configuração é um ficheiro JSON em `~/.config/rediacc/`. O predefinido é `rediacc.json`, e uma configuração com nome usa o seu nome como nome de ficheiro (`production.json`). Os campos estão agrupados por finalidade, e o `schemaVersion` de nível superior (atualmente `3`) permite que a CLI rejeite ficheiros que não compreende.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Secções

| Secção | Conteúdo |
|---|---|
| `id`, `version` | Um UUID fixo e um contador que aumenta a cada alteração, usado para detetar edições em simultâneo no armazenamento de configuração |
| `defaults` | Valores predefinidos não sensíveis, como `machine`, `language` e `universalUser` |
| `credentials` | O par de chaves SSH e os known hosts, e o token da API de DNS |
| `resources.machines` | Os detalhes da ligação SSH de cada máquina |
| `resources.repositories` | O GUID e a chave de disco de cada repositório |
| `resources.backupStrategies` | Agenda, modo, retenção e destinos |
| `infra` | Definições de certificados e de DNS |
| `encryption.mode` | `plaintext` (predefinido) ou `master-password` |
| `remote` | Presente apenas quando a configuração sincroniza com o [armazenamento de configuração encriptado](/pt/docs/config-storage) |

Com `master-password`, cada segredo é encriptado individualmente, e só aparece um pedido quando um comando lê um segredo, pelo que o `rdc machine list` nunca pergunta.

## Editar em segurança

Prefira a CLI a um editor de texto.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- O `config field set` altera um valor. Os campos sensíveis exigem `--current`, que prova que se conhece o valor antigo.
- Um segredo nunca fica na linha de comandos. O `-` lê-o do stdin, o que o mantém fora do histórico da shell e da lista de processos. Cada chamada lê um só valor, por isso o `config field unset` retira primeiro o antigo, e o `--current null` diz depois que não há nenhum. Um valor que não é segredo, como uma porta, pode ficar na linha de comandos.
- O `config edit` abre um editor com os dados ocultados, para pessoas. O `--dump` imprime uma cópia só de leitura, segura para scripts e agentes.
- O `config audit` lista cada alteração, recusa e revelação.

O ficheiro contém chaves SSH, chaves de disco e tokens, pelo que é escrito com permissões `0600`. Nunca o partilhe nem o faça commit. Os campos sensíveis estão [ocultados por omissão](/pt/docs/ai-agents-safety) e só aparecem em texto simples com `--reveal` num terminal interativo.

## Configurações sincronizadas

Uma configuração sincronizada envia apenas conteúdo encriptado, e o servidor recusa uma escrita que tente alterar um valor sensível sem provar o antigo, ou que elimine um campo protegido. Consulte [Segurança do Armazenamento de Configuração](/pt/docs/config-storage-security) e o [Modelo de Segurança](/pt/docs/security-model).

## Relacionado

- [Arquitetura](/pt/docs/architecture)
- [Armazenamento de Configuração](/pt/docs/config-storage)
- [Inscrição e sincronização](/pt/docs/config-storage-sync)
