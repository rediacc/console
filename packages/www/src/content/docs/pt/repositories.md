---
title: "Repositórios"
description: "Crie, monte, liste, faça fork e elimine repositórios encriptados em máquinas remotas."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: pt
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repositórios

Um repositório é uma unidade encriptada e isolada numa máquina remota, com a sua própria chave, que é guardada na configuração do cliente. Depois de montado, oferece um sistema de ficheiros isolado para os dados da aplicação, um daemon Docker dedicado separado do do anfitrião e uma gama de rede privada com um endereço próprio para cada serviço.

## Criar um repositório

```bash
rdc repo create my-app -m server-1 --size 10G
```

O `-m, --machine` e o `--size` (por exemplo `5G` ou `50G`) são obrigatórios. O comando gera os valores do repositório, incluindo:

- **GUID do repositório**: identifica o repositório na máquina.
- **Chave de disco**: a frase-passe que abre o disco do repositório e os seus backups. É guardada na configuração do cliente, no campo `credential`, e não é guardada na máquina.

> **Guarde a chave de disco em segurança.** Uma chave de disco perdida significa que os dados não podem ser recuperados.

## Montar e desmontar

A montagem faz parte da implementação: o `rdc repo up` desencripta e monta o repositório e executa depois o seu Rediaccfile. Não existe um comando de montagem separado.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` não é aceite nesta versão. A aplicação arranca a partir do seu disco. Consulte [Serviços](/pt/docs/services) para arrancar e parar.

## Verificar o estado e listar

```bash
rdc repo status my-app
rdc repo list -m server-1
```

A lista mostra uma coluna `Type`:

| Tipo | Significado |
|---|---|
| `grand` | Um repositório de nível superior |
| `fork` | Um fork de outro repositório |
| `unknown` | A CLI não consegue classificar o repositório, normalmente um resto de uma operação interrompida |

Limpe as entradas desconhecidas com [`rdc machine prune --prune-unknown`](/pt/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Um fork é um repositório novo e independente, com o seu próprio GUID e a sua própria gama de rede. Partilha com o original os dados que não mudaram, pelo que fica pronto em segundos, seja qual for o tamanho, e só ocupa disco extra à medida que muda.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Um fork começa com a chave de disco e os dados do original, incluindo as credenciais guardadas em ficheiros. Consulte [O que o Rediacc não isola](/pt/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Os segredos, as concessões de GPU e as concessões de privilégios não são copiados. Um fork começa sem eles. Consulte [Segredos](/pt/docs/repositories-secrets).
- O `--no-wait` regressa quando os contentores arrancaram. Acompanhe o progresso com `rdc machine status <machine> --containers`.

Para congelar, dar nome e fundir forks como commits git, consulte [Ramificação ao estilo Git](/pt/docs/repo-branching).

## Corrigir a propriedade

Os ficheiros enviados de uma estação de trabalho mantêm a propriedade do utilizador local. Entregue-os ao utilizador universal `rediacc`:

```bash
rdc repo admin ownership my-app
```

O `--uid <uid>` define outro proprietário. O `--root-owned` passa os ficheiros pertencentes ao root para esse proprietário, com `--dry-run` para pré-visualizar e `--undo` para reverter. O [Guia de migração](/pt/docs/migration) mostra quando o usar.

## Validar e aplicar um modelo

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

O `validate` verifica a integridade do sistema de ficheiros. O `template list` mostra os modelos disponíveis.

## Eliminar

```bash
rdc repo delete my-app
```

A aplicação é parada, e a sua máquina conserva o disco durante pelo menos 7 dias. Até lá, pode ser recuperada com os seus dados, os seus segredos e os seus backups na nuvem:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Um fork é eliminado de imediato, e os seus dados não podem ser recuperados. Uma pessoa também pode eliminar uma aplicação de imediato, com `--now` num terminal. Um agente de IA não pode.

Acrescente `--dry-run` para pré-visualizar. Com `--now`, acrescente `--purge-backups` para que os seus backups na nuvem sejam eliminados após o [atraso das eliminações](/pt/docs/backup-restore-retention#delayed-destruction), 7 dias por omissão, em vez de os deixar expirar.

## Relacionado

- [Armazenamento e dimensionamento](/pt/docs/repositories-storage): redimensionar, trim e crescimento automático
- [Limites de recursos](/pt/docs/repositories-limits): memória, CPU, E/S e volume em RAM
- [Segredos](/pt/docs/repositories-secrets): credenciais de implementação
- [Mover um repositório](/pt/docs/repositories-migrate): como decorre uma mudança, e limpeza
- [Serviços](/pt/docs/services)
