---
title: "Cópias de Máquina para Máquina"
description: "Envie um repositório para outra máquina, traga-o de volta, liste o que um envio deixou e migre um repositório entre máquinas."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: pt
sourceHash: "5dd0a8dd9f858783"
sourceCommit: "bbb25e931145d48e56ff90f5c1510e65aa8847a5"
---

# Cópias de Máquina para Máquina

O `rdc repo push` e o `rdc repo pull` copiam um repositório encriptado entre duas máquinas já presentes na configuração, por SSH. A cópia em si não envolve nenhum servidor de conta nem armazenamento na nuvem. Ambos os comandos precisam de uma licença de repositório válida, e uma Licença gratuita é suficiente ([O que cada operação precisa](/pt/docs/subscription-licensing-operations)). Para um histórico ponto a ponto, use antes [snapshots](/pt/docs/backup-restore-snapshots).

Cada comando atua sobre um repositório, indicado por ref (`name`, `name:tag` ou `name@machine`). Não existe uma forma para todos os repositórios.

## Push

```bash
rdc repo push my-app --to server-1
```

A imagem é copiada com o mesmo GUID, pelo que isto é um backup ou uma migração, não um fork. Para uma cópia independente, execute primeiro `rdc repo fork` e envie o fork. O primeiro envio leva a imagem inteira. Os envios seguintes enviam apenas os blocos alterados em relação a uma imagem base retida, sem opções. A cópia fica como artefacto de backup, não como repositório em execução. Transforme-a num com:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opção | Efeito |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destino. Um nome de armazenamento é recusado |
| `--provision <provider>` | Cria o destino através de um fornecedor de nuvem, se não existir |
| `--checkpoint` | Não é aceite nesta versão. A aplicação arranca a partir do seu disco |
| `--force` | Substitui um backup existente |
| `--bwlimit <limit>` | Limite de transferência, como `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Escolhe explicitamente a imagem base ou a estratégia de delta por blocos |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Desmonte o repositório, se estiver montado. O pull recusa-se a substituir um repositório montado, exceto os baseados em diretório.
2. Execute o pull. As opções `--from-machine`, `--force`, `--bwlimit`, `--delta-base` e `--strategy` equivalem às do push.
3. Passe `--up` para montar e implementar no mesmo comando, ou execute `rdc repo up` depois.

## Ver o que um envio deixou

```bash
rdc repo list --machine server-1
```

A cópia aparece com o seu próprio nome. Uma segunda linha com um GUID em bruto é a base retida que torna o envio seguinte incremental. O `rdc backup list --machine <machine>` lê apenas as pastas `hot/` e `cold/` das execuções agendadas, pelo que não mostra uma cópia enviada.

## Migrar

```bash
rdc repo migrate my-app@server-1 --to server-2
```

A migração transfere em duas fases, uma cópia em massa enquanto o repositório corre e uma breve paragem para o delta. Move o repositório, pelo que as imagens de origem são eliminadas no fim. Passe `--keep-source` para as conservar. O push deixa a origem intacta.

| Opção | Efeito |
|--------|--------|
| `--provision <provider>` | Cria o destino através de um fornecedor como `hetzner` ou `linode` |
| `--checkpoint` | Não é aceite nesta versão. A aplicação arranca a partir do seu disco |
| `--skip-dns` | Dispensa a atualização dos registos DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Como no push |

## Relacionado

- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Transferência de Backups](/pt/docs/backup-download)
- [Repositórios](/pt/docs/repositories)
