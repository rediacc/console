---
title: "Verificar e Reparar Backups"
description: "Verifique se os snapshots restauram, comprove que a chave de disco funciona, repare chunks danificados, salve o que resta e leia os alertas de falha."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: pt
sourceHash: "c85e91efbd4a61a6"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Verificar e Reparar Backups

Um snapshot que foi enviado ainda não é um snapshot que restaura. Cada snapshot tem um estado de verificação, e as verificações abaixo fazem-no avançar.

| Estado | Definido por | Comprova |
|-------|--------|--------|
| `unverified` | Todos os snapshots novos | Ainda nada |
| `verified` | A verificação pontual após uma execução, `--deep`, ou uma passagem `--store` limpa | A âncora ou os chunks guardados coincidem com os seus hashes |
| `proven` | `rdc backup check` ou `--restore-test` | A chave de disco abre conteúdo real |
| `failed` | Qualquer verificação que encontrou um problema | Não se deve confiar nele |

Um snapshot `failed` continua falhado até uma verificação que leia os mesmos dados passar. A retenção mantém também o snapshot `verified` mais recente e o `proven` mais recente de cada stream, e eliminar qualquer um deles é recusado.

## Executar uma verificação

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- O `--deep` volta a calcular o hash de todas as células na máquina.
- O `--store` faz o servidor recalcular o hash de todos os chunks guardados e nomear os que faltem ou estejam corrompidos. Abrange o repositório com os seus forks e as suas cópias noutras máquinas, porque partilham chunks.
- O `--restore-test` restaura o snapshot da âncora com um nome descartável a partir do armazenamento, compara-o e elimina a cópia. O `--restore-to <machine>` executa-o noutro local quando a origem não tem espaço livre.
- O `rdc backup check` usa o snapshot mais recente deste repositório proveniente da sua máquina, abre a respetiva listagem com a chave de disco e restaura um ficheiro para um diretório temporário. Verifique um fork como `name:tag`. O `--path <file>` escolhe o ficheiro. Um snapshot sem listagem guardada não fica `proven`.

Os três primeiros não se podem combinar. As unidades agendadas não têm a chave de disco, pelo que `check` e `--restore-test` correm a partir da CLI. Um `check` todos os meses e um `--restore-test` todos os trimestres são uma cadência razoável.

## Verificação agendada

O `rdc backup schedule` acrescenta uma verificação pontual de células aleatórias depois de cada execução e um temporizador diário que verifica por completo um repositório por execução, rodando por todos. O bloco `verify` de uma estratégia ajusta isto.

## Comprovar o restauro em cada máquina

Uma máquina que nunca fez a viagem de ida e volta não tem backup.

1. Execute `rdc backup snapshot my-app`.
2. Confirme-o com `rdc backup manifests my-app -o json`.
3. Execute `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Compare a cópia e execute depois `rdc repo delete my-app-drill --yes`.

O repositório em produção não é tocado. Mantenha em funcionamento qualquer disposição de backup anterior até isto ter passado.

## Reparar e salvar

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

O `repair` faz o servidor reler cada objeto danificado, eliminá-lo apenas se continuar errado e reenviar a célula a partir da âncora da máquina. Recusa-se enquanto um backup tiver a linhagem, marca os snapshots afetados como `failed` e termina com código diferente de zero quando a âncora não tem um chunk. O `--dry-run` não altera nada.

O `--salvage` destina-se a snapshots que não podem ser reparados. Só restaura com um novo nome, escreve as células más como buracos, lista-as por intervalo de bytes e termina com código diferente de zero com `restored-damaged`. Um buraco no cabeçalho de encriptação do repositório torna a imagem impossível de abrir, mas um ficheiro isolado longe de uma célula má continua a restaurar-se com `--path`.

## Chaves de listagem

As listagens de snapshots são seladas para uma chave pública que a CLI instala quando a agenda é implementada. O `rdc backup toc-key sync my-app --dry-run` verifica-a, e o `--replace` troca por uma diferente. Um snapshot sem listagem continua a restaurar por inteiro.

## Alertas de falha

Um snapshot ou verificação falhados, ou uma stream que deixa de reportar, chegam à conta como um e-mail de resumo diário por subscrição, controlado pela preferência de saúde dos backups na página Notifications do portal. O `rdc machine health` mostra uma verificação falhada e termina com código diferente de zero. Os objetivos acrescentam os seus próprios alertas, consulte [Backups de nível crítico](/pt/docs/backup-restore-critical).

## Relacionado

- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Snapshots de Backup](/pt/docs/backup-restore-snapshots)
