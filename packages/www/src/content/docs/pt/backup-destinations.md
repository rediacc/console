---
title: "Destinos de Backup"
description: "Envie cada estratégia de backup para mais do que um armazenamento, restaure a partir do armazenamento que tem o melhor snapshot e consulte uma linha de estado por destino."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: pt
sourceHash: "b01b885de3164b32"
sourceCommit: "ca087e2d584b89f26a36ed19fba9705c57671b42"
---

# Destinos de Backup

Uma estratégia de backup pode escrever em mais do que um armazenamento. Cada destino é um ponto de recuperação separado, com o seu próprio snapshot e linha de estado, pelo que um armazenamento com falhas nunca estraga outro. Todos os armazenamentos pertencem a uma única conta.

## Armazenamentos

Cada subscrição tem um armazenamento chamado `home`, onde escreve um destino que não indique nenhum armazenamento. Podem registar-se mais dois tipos.

- `hosted-r2`: uma segunda região alojada. O registo recebe um id e a região.
- `customer-s3`: um bucket em S3, RustFS ou qualquer serviço compatível com S3. O registo recebe um id, o endpoint HTTPS, o bucket, a região de assinatura (predefinida `us-east-1`) e um par de chaves de acesso.

Uma máquina nunca guarda as chaves de um bucket do cliente, apenas URLs de curta duração para um armazenamento.

O registo é uma chamada à API da conta, não um comando `rdc`: `POST /backups/stores` regista, `GET /backups/stores` lista e `DELETE /backups/stores/<id>` retira. As alterações exigem um token de API com o âmbito `backup:manage`, criado por um proprietário ou administrador atual da organização, e a listagem exige `backup:read`. Cada alteração é auditada, e nenhuma listagem mostra um segredo.

O servidor verifica um armazenamento antes de o aceitar. Os armazenamentos que não impõem somas de verificação são recusados, um endpoint tem de usar HTTPS na porta 443 e não pode estar numa rede interna, e um armazenamento que recusa uma eliminação é registado com a limpeza desativada. Registar um id existente roda as suas credenciais. Um armazenamento não pode ser retirado enquanto um destino ativo o nomear, e o `home` não pode ser retirado.

O plano limita o número de armazenamentos, `home` incluído: 1 com a licença gratuita, 2 no plano Gratuito, 3 no Professional, 5 no Business e 10 no Enterprise.

## Indicar o armazenamento de um destino

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

O `--target <storeId>` exige `--destination` e assume `home` por omissão. Dois destinos ativos da mesma estratégia não podem indicar o mesmo armazenamento, e um armazenamento não registado é recusado com a lista dos ids registados.

Cada execução agendada faz um snapshot por destino ativo, pela ordem de declaração. Um destino com falha não faz saltar o seguinte, e a execução termina mesmo assim com código diferente de zero. O `--replicate-from <storeId>` torna um destino numa réplica que o servidor da conta preenche a partir de outro armazenamento, pelo que a máquina não envia nada para ele.

## Restaurar a partir de um armazenamento

`backup restore`, `backup browse --at` e `backup download --store` aceitam `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Sem `--from`, o servidor da conta ordena os armazenamentos que contêm a linhagem, ficando primeiro aquele cujo snapshot mais recente passou na última verificação. O comando começa aí e passa ao seguinte quando a falha é do armazenamento: um erro do servidor, uma concessão recusada ou um endpoint sem resposta. Um snapshot em falta, expirado ou corrompido tem o mesmo aspeto em todo o lado, pelo que esse erro é mostrado em vez de se tentar outro. Com `--from`, só esse armazenamento é lido. Se a ordenação não puder ser lida, usa-se o `home`.

## Estado por destino

O `rdc backup status` imprime uma linha por destino: o armazenamento, a sua última execução e resultado, o snapshot mais recente, o resultado da última verificação e se a limpeza está ativada. O snapshot mais recente é o de um repositório qualquer da máquina, por isso há mais duas colunas que nomeiam repositórios concretos: `stopped` lista aqueles cujo próprio backup está em atraso, e `noBackup` os que não têm backup próprio. Um backup parado faz o comando terminar com o código de saída 1. Um backup em falta não o faz, porque um agendamento pode deixar um repositório de fora de propósito. Um armazenamento sobre o qual a conta não consegue reportar mostra `-`, e a verificação de execuções em falta corre por armazenamento.

## Quota e limpeza

Os armazenamentos alojados contam para a quota do plano pelos bytes únicos físicos guardados, mostrados pelo `rdc backup usage`. Os bytes de um bucket do cliente não são contados, mas os metadados mantidos para ele são medidos como os de um armazenamento alojado.

Um armazenamento com a limpeza desativada conserva todos os objetos. Os snapshots expirados deixam de ser oferecidos para restauro, e o bucket cresce até o mesmo id ser registado de novo com chaves que possam eliminar.

## Relacionado

- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Retenção e armazenamento](/pt/docs/backup-restore-retention)
- [Backups agendados](/pt/docs/backup-restore-schedules)
