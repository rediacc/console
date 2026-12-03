---
title: "Arranque automático no boot"
description: "Monte repositórios e inicie os seus serviços automaticamente quando uma máquina arranca."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: pt
sourceHash: "fb5985e3fa2c7bbb"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Arranque automático no boot

Sem o arranque automático, os repositórios têm de ser montados e iniciados à mão depois de uma máquina reiniciar. Com o arranque automático ativado, a máquina monta o repositório, inicia o seu daemon Docker e executa o `up()` no arranque. No encerramento, executa o `down()`, pára os daemons e fecha os volumes encriptados.

Ativar o arranque automático guarda um ficheiro de chave do repositório no disco da máquina. Qualquer pessoa com acesso root à máquina pode então montar o repositório sem a frase-passe. Pondere isso primeiro face ao modelo de ameaças.

## Ativar e desativar

```bash
rdc repo admin autostart enable my-app    # asks for the repository passphrase
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

A frase-passe continua a funcionar enquanto o arranque automático está ativo. Desativar remove a chave guardada.

## Depois de uma transferência entre máquinas

Depois de um `repo push`, `repo pull` ou de uma migração, o ficheiro de chave na nova máquina deixa de coincidir. Com o arranque automático ativado, o `rdc repo up` deteta isso e regenera o ficheiro de chave, imprimindo `Refreshing keyfile credential for <guid>`. A frase-passe nunca é alterada. Com o arranque automático desativado a verificação é ignorada, e uma falha não bloqueia a implementação.

## Recuperação depois do boot

Um reconciliador periódico recupera os repositórios que caem depois do arranque. Consulte [Arranque automático e recuperação](/pt/docs/autostart-recovery).

## Relacionado

- [Serviços](/pt/docs/services)
- [Arranque automático e recuperação](/pt/docs/autostart-recovery)
- [Repositórios](/pt/docs/repositories)
