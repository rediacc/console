---
title: "Renovação de Licenças nas Máquinas"
description: "Como as máquinas renovam as suas próprias licenças para backups autónomos, e como ler um backup bloqueado."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: pt
sourceHash: "eae778938efb6be3"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Renovação de Licenças nas Máquinas

Os backups agendados correm sem supervisão e precisam de uma licença que não tenha expirado. A licença de um fork dura no máximo 7 dias, e as máquinas não têm credenciais de conta. A autorrenovação fecha essa lacuna: uma máquina renova a partir da sua própria licença instalada, sem token nem início de sessão.

## Como funciona a renovação

Cada licença regista o endereço do servidor de conta que a assinou. A máquina apresenta a sua licença instalada a esse servidor, que verifica a sua própria assinatura e devolve uma licença nova com nova validade. A máquina instala-a e volta a validá-la. Uma máquina que serve dois servidores de conta renova junto de cada um. A renovação volta também a associar a licença à máquina depois de uma migração de VM.

Cada backup agendado tenta primeiro uma renovação. A tentativa é de melhor esforço, pelo que uma recusa, um problema de rede ou um agente Rediacc mais antigo nunca impedem o próprio backup. As licenças também podem ser atualizadas à mão a partir da estação de trabalho:

```bash
rdc plan refresh -m <machine>
```

Com sessão iniciada, o comando obtém de novo na conta as licenças da máquina. Sem início de sessão, a máquina renova as suas próprias licenças que já devam ser renovadas, como antes de um backup.

Um repositório caducado não bloqueia os outros na mesma máquina.

## Porque é que uma renovação é recusada

| Causa | Solução |
|---|---|
| A subscrição caducou, está suspensa ou passou o seu período de tolerância | Faturação. A renovação retoma quando a subscrição fica ativa |
| O certificado de delegação expirou ou foi revogado | Renove o certificado no servidor on-premise |
| A máquina já não coincide e a tolerância de 40 dias passou | Volte a emitir a partir da máquina atual |

Uma renovação nunca é recusada por causa do número de máquinas, nem porque uma máquina foi removida.

Uma renovação recusada deixa a licença instalada intacta, e a máquina continua a funcionar com ela até esta expirar em definitivo.

## Ler um backup bloqueado

Quando o licenciamento recusa um backup, a máquina regista-o. Verifique com:

```bash
rdc machine status <machine> --licenses
```

A coluna `backups` mostra `BLOCKED` com o motivo, e o mesmo texto é impresso por baixo da tabela como erro. A coluna `renewed` mostra o resultado da última renovação autónoma, incluindo o código de recusa do servidor, que distingue um problema de faturação de um problema de certificado. Uma renovação bem-sucedida ou um backup que passe na verificação limpa a marca. Não é preciso confirmar nada.

## Relacionado

- [O que cada operação precisa](/pt/docs/subscription-licensing-operations)
- [Máquinas e clusters](/pt/docs/subscription-licensing-slots)
- [Cadeia de Licenças e Delegação](/pt/docs/license-chain)
