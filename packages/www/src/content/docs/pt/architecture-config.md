---
title: Estrutura da Configuração
description: O ficheiro de configuração da CLI, o que contém cada secção e como o editar em segurança
category: Concepts
tags:
  - cli
  - configuration
subcategory: architecture
order: 0.2
language: pt
sourceHash: "bd1035f5e4167cbf"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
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
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "...", "networkId": 2816 } }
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
| `resources.repositories` | O GUID, a credencial de encriptação e o ID de rede de cada repositório |
| `resources.backupStrategies` | Agenda, modo, retenção e destinos |
| `infra` | Definições de certificados e de DNS |
| `encryption.mode` | `plaintext` (predefinido) ou `master-password` |
| `remote` | Presente apenas quando a configuração sincroniza com o [armazenamento de configuração encriptado](/pt/docs/config-storage) |

Com `master-password`, cada segredo é encriptado individualmente, e só aparece um pedido quando um comando lê um segredo, pelo que o `rdc machine list` nunca pergunta.

## Editar em segurança

Prefira a CLI a um editor de texto.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
rdc config field set --pointer /credentials/cfDnsApiToken --current "$OLD" --new "$NEW"
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- O `config field set` altera um valor. Os campos sensíveis exigem `--current`, que prova que se conhece o valor antigo.
- O `config edit` abre um editor com os dados ocultados, para pessoas. O `--dump` imprime uma cópia só de leitura, segura para scripts e agentes.
- O `config audit` lista cada alteração, recusa e revelação.

O ficheiro contém chaves SSH, credenciais de repositórios e tokens, pelo que é escrito com permissões `0600`. Nunca o partilhe nem o faça commit. Os campos sensíveis estão [ocultados por omissão](/pt/docs/ai-agents-safety) e só aparecem em texto simples com `--reveal` num terminal interativo.

## Configurações sincronizadas

Uma configuração sincronizada envia apenas conteúdo encriptado, e o servidor recusa uma escrita que tente alterar um valor sensível sem provar o antigo, ou que elimine um campo protegido. Consulte [Segurança do Armazenamento de Configuração](/pt/docs/config-storage-security) e o [Modelo de Segurança](/pt/docs/security-model).

## Relacionado

- [Arquitetura](/pt/docs/architecture)
- [Armazenamento de Configuração](/pt/docs/config-storage)
- [Inscrição e sincronização](/pt/docs/config-storage-sync)
