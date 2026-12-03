---
title: "Repositórios"
description: "Crie, monte, liste, faça fork e elimine repositórios encriptados com LUKS em máquinas remotas."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: pt
sourceHash: "a55e02da7f8ec219"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Repositórios

Um repositório é uma imagem de disco encriptada com LUKS numa máquina remota. Depois de montado, oferece um sistema de ficheiros isolado para os dados da aplicação, um daemon Docker dedicado separado do do anfitrião e um intervalo privado de IPs de loopback para os seus serviços.

## Criar um repositório

```bash
rdc repo create my-app -m server-1 --size 10G
```

O `-m, --machine` e o `--size` (por exemplo `5G` ou `50G`) são obrigatórios. O comando imprime três valores gerados:

- **GUID do repositório**: identifica a imagem encriptada na máquina.
- **Credencial**: a frase-passe que desbloqueia a imagem. É guardada na configuração local da CLI e não é guardada na máquina.
- **ID de rede**: seleciona a sub-rede de loopback do repositório.

> **Guarde a credencial em segurança.** Uma credencial perdida significa que os dados não podem ser recuperados.

## Montar e desmontar

A montagem faz parte da implementação: o `rdc repo up` desencripta e monta o repositório e executa depois o seu Rediaccfile. Não existe um comando de montagem separado.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

O `rdc repo down --checkpoint` cria um checkpoint CRIU dos contentores com a etiqueta `rediacc.checkpoint=true` antes de desmontar. Consulte [Serviços](/pt/docs/services) para arrancar e parar.

## Verificar o estado e listar

```bash
rdc repo status my-app
rdc repo list -m server-1
```

A lista mostra uma coluna `Type`:

| Tipo | Significado |
|---|---|
| `grand` | Um repositório de nível superior |
| `fork` | Um fork copy-on-write de outro repositório |
| `unknown` | A CLI não consegue classificar o repositório, normalmente um resto de uma operação interrompida |

Limpe as entradas desconhecidas com [`rdc machine prune --prune-unknown`](/pt/docs/pruning#phase-3---prune-unknown-surgical).

## Fork

Um fork é um novo repositório com o seu próprio GUID e ID de rede que partilha os dados do original através de copy-on-write. O fork demora aproximadamente o mesmo em qualquer tamanho.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- Um fork partilha a credencial e os dados em disco do original, incluindo as credenciais guardadas em ficheiros. Consulte [O que o Rediacc não isola](/pt/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Os segredos, as concessões de GPU e as concessões de privilégios não são copiados. Um fork começa sem eles. Consulte [Segredos](/pt/docs/repositories-secrets).
- O `--no-wait` regressa quando os contentores arrancaram. Acompanhe o progresso com `rdc machine status <machine> --containers`.

Para congelar, dar nome e fundir forks como commits git, consulte [Ramificação ao estilo Git](/pt/docs/repo-branching).

## Corrigir a propriedade

Os ficheiros enviados de uma estação de trabalho chegam com o UID local. Defina-os para o utilizador universal (UID 7111):

```bash
rdc repo admin ownership my-app
```

O `--uid <uid>` define outro proprietário. O `--root-owned` passa os ficheiros pertencentes ao root para esse proprietário, com `--dry-run` para pré-visualizar e `--undo` para reverter. O [Guia de migração](/pt/docs/migration) mostra quando o usar.

## Validar e aplicar um modelo

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

O `validate` verifica a integridade do sistema de ficheiros. O `template list` mostra os modelos disponíveis.

## Eliminar

```bash
rdc repo delete my-app
```

Eliminar destrói a imagem encriptada e não pode ser desfeito. A entrada de configuração de um fork é arquivada e pode ser restaurada com `rdc repo admin archive restore`. Para um repositório grand, o `--archive-config` arquiva também a entrada. Acrescente `--dry-run` para pré-visualizar, ou `--purge-backups` para eliminar já os seus backups na nuvem em vez de os deixar expirar.

## Relacionado

- [Armazenamento e dimensionamento](/pt/docs/repositories-storage): redimensionar, trim e crescimento automático
- [Limites de recursos](/pt/docs/repositories-limits): memória, CPU, E/S e volume em RAM
- [Segredos](/pt/docs/repositories-secrets): credenciais de implementação
- [Mover um repositório](/pt/docs/repositories-migrate): migração em direto e limpeza
- [Serviços](/pt/docs/services)
