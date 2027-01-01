---
title: "Migrar um repositório"
description: "Mova um repositório para outra máquina com uma breve indisponibilidade e limpe os restos depois de operações falhadas."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: pt
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Migrar um repositório

O `rdc repo migrate` move um repositório de uma máquina para outra. A primeira cópia é feita enquanto a aplicação está em execução. Depois a aplicação para, seguem-se as alterações feitas entretanto, e ela arranca na nova máquina. A indisponibilidade é o encerramento da aplicação, essa última cópia e o arranque na nova máquina, normalmente de segundos a alguns minutos.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Como decorre uma migração

1. **Pré-cópia.** Os dados são transferidos enquanto o repositório continua a correr na origem.
2. **Comutação.** O repositório pára na origem, uma passagem final sincroniza as alterações restantes e o repositório arranca no destino.
3. **Mudança.** O encaminhamento passa a apontar para a nova máquina e o DNS é atualizado, a menos que se passe `--skip-dns`.

Uma aplicação é movida juntamente com os seus forks. Todos são copiados primeiro, enquanto estão em execução. Depois cada um para, é movido e arranca sozinho, a aplicação em primeiro lugar. Quando o disco está encriptado e a configuração não tem a palavra-passe dele, esta é pedida antes de se copiar qualquer coisa.

As duas máquinas precisam de uma versão do Rediacc que conheça esta mudança. Quando uma tem uma versão mais antiga, nada é copiado, e o comando indica a máquina a atualizar: `rdc machine setup <machine>`.

## O disco antigo

A máquina antiga conserva o disco de cada aplicação durante pelo menos 7 dias após o arranque na nova máquina. O disco fica mais tempo quando a máquina antiga está desligada entretanto, porque só contam as horas em que está a funcionar. Nada arranca a partir dele. O `rdc repo deleted list` mostra-o com a sua data de fim. Com `--keep-source`, fica até que uma pessoa o elimine, num terminal: `rdc repo delete my-app@server-1 --now`.

Para trazer a aplicação de volta com tudo o que foi escrito desde então, use o mesmo comando no sentido inverso. Isso é possível de imediato. Enquanto o disco antigo lá estiver, só as diferenças são transferidas:

```bash
rdc repo migrate my-app --to server-1
```

Para isso, o disco antigo é apenas lido. Mantém a sua própria data de fim, pelo que a máquina antiga fica então com dois discos da aplicação: o que está em uso e o mais antigo. O `rdc repo deleted list` indica os dois. Uma pessoa num terminal elimina o mais antigo com `rdc repo delete my-app@server-1 --old-disk`. Até lá, a aplicação não pode ser eliminada nem voltar a ser movida.

Para recuperar o disco antigo tal como está, sem o que foi escrito desde então, elimine primeiro a aplicação na nova máquina, para que nunca haja duas cópias dela a receber dados novos, e depois recupere o disco antigo:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Uma aplicação que tem forks é indicada com a sua tag na eliminação, aqui `my-app:latest@server-2`.

## Quando uma mudança é interrompida

O comando diz onde estão a aplicação e cada fork: na máquina antiga, na nova, ou parados a meio caminho com os dados completos. Ao lado de cada um está o comando que permite continuar. Na maioria dos casos, é novamente o mesmo `rdc repo migrate`, que consulta as duas máquinas e continua onde a mudança parou. O `rdc repo status my-app` indica também uma mudança que ainda está em aberto, com os dois caminhos a seguir: o comando que a conclui e o que desiste dela.

Para desistir de uma mudança enquanto a aplicação ainda está na máquina antiga, indique o mesmo destino com `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

A aplicação fica onde está, e a cópia que aguarda no destino é eliminada. O comando diz também quais, entre a aplicação e os seus forks, estão em execução. Uma mudança que é interrompida deixa parado o que já estava parado antes dela. Logo após uma interrupção, a máquina pode ainda estar a arrancar novamente a aplicação: o comando pede então que se repita daí a alguns minutos. Se a mudança já tiver avançado mais, a desistência é recusada, com indicação do comando que conclui a mudança. O `--abandon` também funciona para uma aplicação que, entretanto, tenha sido eliminada na máquina antiga. Só uma pessoa pode desistir de uma mudança assim, e apenas enquanto a máquina antiga provar que ainda tem o disco completo.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opções

| Opção | Descrição |
|---|---|
| `--to <place>` | Máquina ou cluster de destino |
| `--provision <provider>` | Aprovisiona primeiro o destino através de um fornecedor de nuvem, por exemplo `hetzner` ou `linode` |
| `--checkpoint` | Não é aceite nesta versão. A aplicação arranca a partir do seu disco |
| `--bwlimit <limit>` | Limite de transferência, por exemplo `12.5M`, `12Mi` ou `100Mbps` |
| `--skip-dns` | Deixa os registos DNS inalterados |
| `--keep-source` | Mantém o disco antigo até que uma pessoa o elimine. Sem esta opção, é removido após pelo menos 7 dias |
| `--abandon` | Desiste de uma mudança interrompida, enquanto a aplicação ainda está na máquina antiga |
| `--delta-base <guid>`, `--strategy <strategy>` | Controlo avançado do delta da comutação. Consulte [transferência delta](/pt/docs/repo-branching-delta) |

## Push ou migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operação | Cópia | Mudança |
| Origem depois | Inalterada | Parada, o seu disco é conservado durante pelo menos 7 dias, ou com `--keep-source` até que uma pessoa o elimine |
| Indisponibilidade | Nenhuma | Breve comutação |
| Atualização do DNS | Não | Sim, a menos que se use `--skip-dns` |
| Utilização típica | Backup, clone de staging | Substituição de uma máquina |

## Limpar os restos

Depois de eliminar repositórios ou de recuperar de operações falhadas, podem ficar diretórios de montagem órfãos e ficheiros de bloqueio. Pré-visualize e depois remova-os:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Só são removidos os recursos sem imagem de repositório correspondente, e os diretórios de montagem não vazios nunca são removidos. Consulte [Limpeza](/pt/docs/pruning) para o conjunto completo de opções.

## Relacionado

- [Repositórios](/pt/docs/repositories)
- [Tutorial de migração em direto](/pt/docs/tutorial-live-migration)
- [Guia de migração](/pt/docs/migration)
