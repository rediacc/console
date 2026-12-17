---
title: "Ferramentas"
description: "Sincronize ficheiros, abra terminais, faça túneis de portas e ligue o VS Code a máquinas e repositórios por SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: pt
sourceHash: "bb3fdb758215a1a5"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Ferramentas

Quatro comandos cobrem o trabalho diário em máquinas e repositórios: o `repo sync` move ficheiros, o `term` abre shells, o `repo logs` e o `repo exec` chegam aos contentores e o `vscode` abre um editor. Todos correm por SSH e não precisam de nenhum agente no servidor. As autoatualizações da CLI estão em [Instalação](/pt/docs/installation).

## Sincronizar ficheiros

O `repo sync` usa rsync sobre SSH. Os caminhos remotos são relativos à montagem do repositório.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

O `--local` aceita vários caminhos no envio. O `--remote` e o `--remote-file` são mutuamente exclusivos, e o `--remote-file` aceita exatamente um ficheiro local.

| Opção | Descrição |
|--------|-------------|
| `--dry-run` | Pré-visualiza as alterações sem transferir |
| `--mirror` | Elimina os ficheiros a mais no destino; apenas origens que são diretórios |
| `--verify` | Verifica as somas de verificação após a transferência |
| `--exclude <patterns...>` | Ignora os caminhos correspondentes |

## Abrir um terminal

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Um nome de máquina abre uma shell no servidor. Um nome de repositório abre uma shell dentro da sandbox do repositório, com o `DOCKER_HOST` definido para o daemon do próprio repositório, pelo que o `docker ps` lista apenas os seus contentores. O `-c` executa um comando e termina.

## Chegar aos contentores

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Ambos os comandos indicam o contentor com `-c`. O `repo logs` aceita também `--lines <n>` e `--timestamps`. O `repo exec` aceita `-i` para manter o stdin aberto, de que uma shell precisa, e `-u <user>`.

O estado dos contentores de uma máquina inteira obtém-se com `rdc machine status server-1 --containers`.

## Reencaminhar uma porta

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

O túnel abre uma porta local que chega ao contentor. Sem `--port`, o comando deteta a porta de um único contentor em execução.

## Usar o VS Code

Instale a extensão [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) e depois:

```bash
rdc vscode connect my-app
```

O comando encontra o VS Code, escreve a configuração SSH e abre uma janela Remote SSH no caminho do repositório. Comandos relacionados:

O `rdc vscode list` mostra as ligações que criou, o `rdc vscode cleanup` remove-as (`--all` para todas) e o `rdc vscode check` verifica o VS Code e a extensão.

### VS Code no navegador

Sem um VS Code local, sirva o editor a partir de dentro da sandbox do repositório e abra-o em qualquer navegador:

```bash
rdc vscode connect my-app --browser
```

O servidor do editor é instalado na máquina uma vez e corre dentro da sandbox, pelo que a árvore de ficheiros e o terminal veem exatamente o que o repositório vê. Um túnel SSH e um URL por sessão abrem o navegador. O servidor continua a correr depois de o túnel fechar, pelo que uma nova ligação o reutiliza. Gira-o com `rdc vscode serve status my-app` e `rdc vscode serve stop my-app`.

| Opção | Descrição |
|--------|-------------|
| `--no-open` | Imprime o URL em vez de abrir o navegador |
| `--url-only` | Imprime uma linha de URL para scripts e mantém o túnel |
| `--server-provider <id>` | `openvscode` (predefinido) ou `code-server` |
| `--server-archive <file>` | Instala a partir de um tarball já presente na máquina, sem internet |

## Relacionado

- [Repositórios](/pt/docs/repositories)
- [A CLI e o agente do servidor](/pt/docs/rdc-vs-renet)
- [Guia Rápido](/pt/docs/rdc-cheat-sheet)
- [Resolução de Problemas](/pt/docs/troubleshooting)
