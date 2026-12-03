---
title: Inscrição e Sincronização do Armazenamento de Configuração
description: Ligue a CLI ao armazenamento de configuração, inscreva máquinas sem interface, leia offline e restaure versões
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: pt
sourceHash: "c105feffbce711ba"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Inscrição e sincronização

O `rdc vault enable` liga a configuração ativa da CLI ao armazenamento encriptado. Depois de ligada, a configuração sincroniza a cada comando, as leituras funcionam offline e as versões antigas podem ser restauradas.

## Ligar a CLI

1. Inicie sessão com `rdc auth login`.
2. Execute `rdc vault enable`. A CLI imprime uma ligação e um **código de emparelhamento**, como `7KQ2-M9XD-P4RT`.
3. Abra a ligação num navegador com sessão iniciada na mesma conta e introduza o código de emparelhamento do terminal.
4. Desbloqueie com uma chave de desbloqueio.
5. A CLI guarda a sua chave de dispositivo no porta-chaves do sistema operativo e comunica o êxito.

O pedido expira ao fim de 10 minutos, e o Ctrl+C cancela-o. A CLI e o navegador nunca comunicam diretamente, pelo que isto funciona num servidor sem navegador, no WSL com o navegador no Windows, ou com um telemóvel. Uma ligação que tenha sido trocada falha a comparação do código de emparelhamento e nada é libertado.

Quando o armazenamento está vazio, ativar semeia-o a partir da configuração local e volta a obtê-la para comprovar a viagem de ida e volta. Quando o armazenamento já tem conteúdo, o enable reconcilia com ele e aborta perante uma divergência real, a menos que se passe `--force`. O `--config-id <id>` associa a uma configuração existente.

## Máquinas sem interface

Um servidor ou runner de CI sem navegador inscreve-se com um segredo de máquina.

1. Emita o segredo na página **Machine secrets** com o armazenamento desbloqueado. O segredo `RM1-` é mostrado uma vez com o seu id e tem o âmbito da organização, de uma equipa ou de uma configuração.
2. Crie um token de API com o âmbito `config:enroll`.
3. Inscreva:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

O segredo vem de `REDIACC_MACHINE_SECRET`, ou então da entrada padrão, ou de um pedido oculto, e nunca é um argumento da linha de comandos. Um segredo de máquina atua como o membro que o emitiu. Revogá-lo impede novas inscrições e os seus tokens.

## Leituras e escritas offline

- **As leituras funcionam offline** a partir de uma cache encriptada, com um aviso de desatualização que indica a versão e a hora em cache.
- **As escritas exigem o servidor** e falham de forma fechada. Um comando que terminou com êxito significa que a alteração está no servidor.
- **As edições simultâneas** de duas máquinas são fundidas por pull, repetição e push, pelo que uma edição simultânea noutro local não é substituída.
- **Uma configuração local** sem bloco `remote` funciona totalmente offline.

## O que sincroniza

Tudo numa configuração sincroniza, exceto estes campos locais ao dispositivo: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` e `account.e2ePublicKey`.

## Versões e restauro

O servidor guarda as últimas 50 versões de cada configuração.

```bash
rdc vault versions
rdc vault restore <version>
```

Um restauro publica o conteúdo antigo como uma nova versão por cima da atual, e todos os dispositivos a recebem no pull seguinte. O `rdc vault status` mostra a ligação e o `rdc vault disable` desliga-a.

## Relacionado

- [Armazenamento de Configuração](/pt/docs/config-storage)
- [Chaves e recuperação](/pt/docs/config-storage-keys)
- [Estrutura da configuração](/pt/docs/architecture-config)
