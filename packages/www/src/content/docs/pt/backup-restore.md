---
title: "Cópia de Segurança e Restauro"
description: "Faça snapshots de repositórios encriptados para armazenamento de chunks, onde só as células alteradas são enviadas e cada snapshot restaura diretamente, ou mantenha uma cópia noutra máquina."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: pt
sourceHash: "0d2da61a5cca09fd"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Cópia de Segurança e Restauro

O Rediacc faz backup de repositórios encriptados e restaura-os na mesma máquina ou numa diferente. O que sai da máquina é texto cifrado, e a chave de disco do repositório, guardada na configuração, é necessária para restaurar.

Existem dois caminhos independentes. Um repositório com backup de uma forma não tem backup da outra.

| Caminho | Comando | Utilização |
|------|---------|-----|
| Snapshots para armazenamento de chunks | `rdc backup snapshot` | Histórico para onde recuar. O caminho principal |
| Uma cópia noutra máquina | `rdc repo push`, `rdc repo pull` | O estado atual em hardware sob controlo direto. Sem conta na nuvem |

## Fazer um snapshot

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

A primeira execução envia todas as células escritas. As execuções seguintes enviam apenas as células que o armazenamento ainda não tem, e cada snapshot restaura diretamente, sem cadeia de incrementos. Os snapshots precisam de um servidor de conta acessível pela máquina e de um repositório licenciado; sem eles o comando é recusado, `--dry-run` incluído. Consulte [Snapshots](/pt/docs/backup-restore-snapshots).

## Restaurar

O `rdc backup restore` transforma um backup num repositório ativo. É o mesmo comando para o armazenamento de chunks e para uma cópia que um push deixou numa máquina.

**A primeira regra da recuperação:** Nunca trabalhe na única cópia de um cliente. Faça primeiro uma cópia e restaure para um local novo.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Liste os ids completos dos snapshots com `rdc backup manifests my-app -o json`; a tabela mostra uma forma abreviada. A lista inclui também os snapshots dos forks do repositório e os de máquinas onde esteve antes, cada um com o seu repositório e a sua máquina.
2. Escolha o ponto no tempo com `--at`, que aceita um id de snapshot ou uma hora RFC 3339. Uma hora resolve-se para o snapshot mais recente deste repositório proveniente desta máquina, igual ou anterior a essa hora, e uma hora sem snapshot anterior é recusada. Antes de ler o que quer que seja, o restauro diz de que repositório, máquina e momento é o snapshot. Se o snapshot for de outro repositório, como um fork, pergunta primeiro, e sem terminal interrompe-se.
3. Dê nome ao resultado com `--as`. Um restauro com um novo nome não substitui nada, e um nome que já existe é recusado.
4. Acrescente `--up` para implementar o repositório depois da transferência.

Antes de colocar o que quer que seja, o restauro abre como teste a imagem montada com a chave de disco da configuração. Uma falha não coloca nada e mantém a transferência preparada para uma nova tentativa. O `--allow-unopenable` coloca uma imagem anterior a uma mudança da chave de disco.

Os segredos guardados na Rediacc não voltam com um restauro: omita `--up`, volte a defini-los com `rdc repo secret set <repo> --key <KEY> --value - --current ""` e depois inicie o repositório com `rdc repo up <repo>`. Consulte [Segredos do repositório](/pt/docs/repositories-secrets).

| Opção | Efeito |
|------|--------|
| `--from <storeId>` | Lê um armazenamento indicado, sem alternativa. Consulte [Destinos de Backup](/pt/docs/backup-destinations) |
| `--any-stream` | Com `--at`, lista também os backups de forks e de outras máquinas e pergunta qual usar. Sem terminal, o comando termina mostrando a lista, e com um id de snapshot a opção confirma que se pretende outro repositório |
| `--path <file-or-dir>` | Restaura apenas esse caminho, com `--at` |
| `--to <dir>` | Com `--path`, onde o colocar |
| `--no-seed` | Obtém todos os chunks do armazenamento, o que comprova que o armazenamento é legível |
| `--salvage` | Continua para lá dos chunks perdidos, com `--as`. Consulte [Verificar e reparar](/pt/docs/backup-restore-verify) |

O [armazenamento de configuração](/pt/docs/config-storage) devolve a chave de disco numa máquina nova.

Um backup só abre com a chave de disco do seu repositório, e a conta nunca a tem em forma legível. A chave de disco está na configuração da estação de trabalho que criou o repositório.

- **Com o armazenamento de configuração.** Execute `rdc auth login`, depois `rdc vault enable`, adicione a máquina nova e restaure. Uma chave de desbloqueio ou o código de recuperação abre o armazenamento de configuração.
- **Sem ele.** Copie o ficheiro de configuração da estação de trabalho antiga, ou uma cópia de segurança desse ficheiro, para o diretório de configuração e indique-o com `--config <name>`. Quando não resta nenhuma cópia, ninguém consegue abrir os backups. O `rdc vault enable` evita esta situação, desde que tenha sido executado antes da perda.

## Retenção

O servidor limpa os snapshots sob uma política de retenção por linhagem de repositório. Declare uma com `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. As regras, as pré-visualizações e a eliminação atrasada estão em [Retenção e armazenamento](/pt/docs/backup-restore-retention).

## Armazenamento de backups alojado

A página Storage do portal, em `/account/backup-storage`, mostra a utilização do backup alojado face à franquia do plano e os repositórios que a usam. Uma máquina com licença gratuita não tem backup alojado. Acima da franquia, os backups existentes são mantidos e os novos envios ficam bloqueados até a utilização baixar ou o plano crescer.

## Nesta secção

- [Snapshots](/pt/docs/backup-restore-snapshots): como funcionam, custo e limites.
- [Snapshots a frio](/pt/docs/backup-restore-cold): execuções consistentes com a aplicação.
- [Cópias de máquina para máquina](/pt/docs/backup-restore-machine-copy): push, pull e migração.
- [Retenção e armazenamento](/pt/docs/backup-restore-retention): política, eliminação atrasada, utilização.
- [Verificar e reparar](/pt/docs/backup-restore-verify): escada de verificação, teste da chave de disco, salvamento.
- [Backups de nível crítico](/pt/docs/backup-restore-critical): objetivos, hooks, tamanho da célula.
- [Backups agendados](/pt/docs/backup-restore-schedules): estratégias e temporizadores.

## Relacionado

- [Destinos de Backup](/pt/docs/backup-destinations)
- [Transferência de Backups](/pt/docs/backup-download)
- [Limpeza](/pt/docs/pruning)
