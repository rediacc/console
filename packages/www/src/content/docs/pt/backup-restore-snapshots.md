---
title: "Snapshots de Backup"
description: "Como funcionam os snapshots em armazenamento de chunks, quanto custam face à quota e o que não prometem."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: pt
sourceHash: "5855f1495a5b6d85"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Snapshots de Backup

Um snapshot corta a imagem do repositório em células de tamanho fixo. Cada célula é um buraco, o que significa que nunca nada foi escrito ali, ou é guardada sob uma chave que é o SHA-256 do seu texto cifrado. As propriedades abaixo decorrem disso.

## Propriedades

- **Só as alterações custam alguma coisa.** A primeira execução envia todas as células escritas. As execuções seguintes leem apenas as extensões que mudaram e enviam as células que o armazenamento não tem.
- **Dados idênticos são guardados uma só vez.** Os snapshots que partilham uma célula partilham o objeto, tal como um repositório e os seus [forks](/pt/docs/tutorial-forking).
- **Os restauros não ficam mais lentos com a idade.** Um snapshot resolve-se numa lista completa de células que é obtida diretamente. Os buracos continuam buracos, pelo que uma imagem esparsa é restaurada esparsa.
- **Cada snapshot é autónomo.** Não é preciso manter nenhum backup completo, e nenhum incremento partido invalida os seguintes.
- **A verificação é voltar a calcular os hashes.** Consulte [Verificar e reparar](/pt/docs/backup-restore-verify).
- **Uma execução interrompida retoma.** As células que já chegaram não são enviadas de novo.

## Comandos

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Opção | Efeito |
|--------|--------|
| `--dry-run` | Apenas planeia. Continua a precisar da licença e de um servidor de contas |
| `--cold` | Pára os contentores durante o congelamento. Consulte [Snapshots a frio](/pt/docs/backup-restore-cold). Não é combinável com `--dry-run` |
| `--reseed` | Desconfia da âncora local e envia o inventário completo. Volta a cobrar quota |
| `--accept-identity-change` | Aceita a imagem como nova base após uma alteração de identidade LUKS ou uma redução. Uma execução agendada nunca o leva |
| `--bwlimit <rate>` | Limite de envio, sem limite por omissão |
| `--read-bwlimit <rate>` | Limite de leitura da imagem a partir do disco (predefinido `50M`, `0` = sem limite) |
| `--parallelism <n>` | Chunks enviados em simultâneo (predefinido 4) |
| `--hash-parallelism <n>` | Processos de cálculo de hashes (predefinido 1, `0` = um por CPU, até 16) |
| `--cpu-limit <percent>` | Teto de CPU, 1-100 (predefinido 50) |

## Custo

A quota conta os bytes únicos físicos guardados depois da deduplicação, pelo que trinta snapshots de um repositório que muda devagar custam quase como um. O `rdc backup usage` mostra os bytes guardados face à quota. As franquias dos planos estão na [página de preços](/pt/pricing). Uma máquina com licença gratuita não tem backup alojado, e os comandos de backup recusam-na com uma mensagem de upgrade.

## O que um snapshot não promete

- **Um repositório de cada vez.** Dois repositórios dependentes não são captados como um par coordenado.
- **Não é replicação contínua.** As escritas desde o último snapshot podem perder-se.
- **Não é WORM certificado.** As células são escritas apenas em criação, a concessão de uma máquina não pode eliminar, e a eliminação acontece no servidor sob retenção. Isso impede que uma máquina comprometida destrua os seus backups, mas não é uma certificação de conformidade.

## Relacionado

- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Destinos de Backup](/pt/docs/backup-destinations)
- [Retenção e armazenamento](/pt/docs/backup-restore-retention)
