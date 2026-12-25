---
title: "A CLI e o agente do servidor"
description: "O que corre na estação de trabalho, o que corre no servidor e porque o trabalho do dia a dia só precisa do rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: pt
sourceHash: "fc35718b4066450d"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# A CLI e o agente do servidor

O Rediacc tem duas partes. A CLI `rdc` corre na estação de trabalho e o agente Rediacc corre em cada servidor. Só o `rdc` é instalado manualmente. Todas as tarefas começam no `rdc`.

| | rdc | Agente Rediacc |
|---|-----|-------|
| **Executa em** | A estação de trabalho | Cada servidor |
| **Liga-se via** | SSH | Recebe trabalho do `rdc` |
| **Usado por** | Todos | Comandado pelo `rdc`, nada a operar manualmente |
| **Instalar** | Instalado manualmente | Instalado e mantido atualizado pelo `rdc` |

> O trabalho do dia a dia faz-se inteiramente no `rdc`.

## Como Trabalham em Conjunto

Cada comando `rdc` faz todo o trabalho a partir da estação de trabalho:

1. Lê a config local (`~/.config/rediacc/rediacc.json`)
2. Liga-se ao servidor via SSH
3. Atualiza o agente Rediacc no servidor se for necessária uma versão mais recente
4. Executa a operação no servidor
5. Devolve o resultado ao terminal

O fluxo de trabalho não inclui nenhuma sessão SSH manual nem nenhum passo de instalação no servidor.

## Use `rdc` para o Trabalho Normal

Todas as tarefas comuns passam pelo `rdc` na estação de trabalho:

```bash
# Configurar um novo servidor
rdc machine setup server-1

# Criar e iniciar um repositório
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Parar um repositório
rdc repo down my-app

# Verificar a saúde da máquina
rdc machine health server-1
```

Consulte o [Início Rápido](/pt/docs/quick-start) para um percurso completo.

Para uma shell interativa num servidor, `rdc term connect server-1` abre uma. Um pequeno conjunto de comandos para trabalhar diretamente no servidor, como a recuperação de emergência quando a estação de trabalho não consegue ligar, está listado na [Referência do Servidor](/pt/docs/server-reference). Precisam de privilégios de root (`sudo`).

## Experimental: `rdc ops` (VMs Locais)

`rdc ops` gere um cluster de VMs local na estação de trabalho:

```bash
rdc ops setup              # Instalar pré-requisitos (KVM ou QEMU)
rdc ops up --basic         # Iniciar um cluster mínimo
rdc ops status             # Verificar estado das VMs
rdc ops ssh --vm-id 1  # SSH para a VM de ponte
rdc ops ssh --vm-id 1 -c hostname  # Executar um comando na VM de ponte
rdc ops down               # Destruir o cluster
```

> Funciona através do adaptador local.

Estes comandos executam localmente, não via SSH. Consulte [VMs Experimentais](/pt/docs/experimental-vms) para documentação completa.

## Nota sobre o Rediaccfile

Um `Rediaccfile` inicia e para os seus serviços com `renet compose -- ...`, um comando do agente Rediacc. As funções do Rediaccfile são executadas no servidor, onde o agente já está instalado, pelo que o mesmo ficheiro funciona em todas as máquinas.

A partir da estação de trabalho, inicie e pare cargas de trabalho com `rdc repo up` e `rdc repo down`.
