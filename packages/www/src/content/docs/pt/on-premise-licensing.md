---
title: "Licenciamento On-Premise"
description: "Como um servidor on-premise é licenciado com um certificado de delegação, e como o aplicar, renovar e diagnosticar."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: pt
sourceHash: "96f35a9e6d25421a"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Licenciamento On-Premise

Um servidor on-premise emite licenças localmente ao abrigo de um certificado de delegação assinado a montante. O certificado autoriza a chave de assinatura do próprio servidor e mantém-no dentro dos limites do plano da subscrição. A conceção criptográfica está em [Cadeia de Licenças e Delegação](/pt/docs/license-chain). Esta página trata das operações.

## Uma subscrição, uma instalação

Uma subscrição tem no máximo um certificado de delegação ativo. Cada instalação aplica os seus limites ao seu próprio registo local, pelo que um segundo certificado multiplicaria a quota sem forma de a conciliar. Ambientes separados, como staging, recuperação de desastres ou outra região, precisam de uma subscrição cada. Criar um segundo certificado ativo é recusado, indicando o certificado existente e a escolha entre renovar (o que preserva a cadeia) ou revogar e recriar (o que a repõe).

## Como chega o certificado

A instalação gera as chaves de assinatura na máquina, e a conta com sessão iniciada emite um certificado para essa chave exata. A instalação precisa de um início de sessão que possa emitir certificados de delegação. Um início de sessão antigo ou um membro sem esse âmbito é instruído a executar `rdc auth login` de novo como proprietário ou administrador com 2FA. Os certificados podem também ser criados no portal, em **Delegation certs**. Para as máquinas sem rota para o servidor de contas, consulte [On-premise offline e CLI](/pt/docs/on-premise-offline).

## Substituir ou renovar um certificado

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

O comando entrega o certificado ao servidor em execução, que o verifica e responde. Um servidor com HTTPS de saída para o servidor de contas renova automaticamente à medida que a expiração se aproxima, usando um token só de renovação criado durante a instalação. Uma renovação falhada mantém o certificado atual até expirar e tenta de novo mais tarde.

## Quando um certificado é recusado

Um certificado que o servidor recusa no arranque não o impede de arrancar. O servidor inicia no nível gratuito, a assinatura de licenças fica indisponível, e o `rdc server status` mostra `cert REFUSED (reason)`. Execute `rdc server cert apply` com um certificado válido para o reparar. Um certificado expirado degrada o servidor para o nível gratuito da mesma forma, e os serviços em execução continuam a funcionar.

| Motivo | Causa |
|---|---|
| `malformed` | O ficheiro não é um certificado válido |
| `bad-signature` | Não está assinado pela chave a montante configurada |
| `wrong-key` | Emitido para uma chave diferente da deste servidor |
| `expired` | Já passou a sua validade |
| `not-newer` | Não é mais recente do que o certificado em vigor |
| `other-subscription` | Pertence a uma subscrição diferente |
| `chain-ahead`, `chain-fork` | Não coincide com o registo local de emissões do servidor |
| `no-upstream-key` | O servidor não tem chave a montante com que verificar |

## Propriedades de segurança

O modelo de delegação defende contra licenças forjadas (o servidor assina apenas dentro dos limites do plano), partilha de certificados entre implementações (a divergência da cadeia é detetada na renovação), contorno da quota com várias instalações (um certificado por subscrição) e reversão da cadeia. O token de renovação concede apenas a renovação.

Não defende contra uma chave privada on-premise divulgada, que pode assinar licenças até o certificado expirar. Revogue o certificado, emita um novo para uma nova chave e trate as licenças assinadas pela chave antiga como suspeitas. A chave mestra a montante é a raiz de confiança.

## Relacionado

- [Instalação On-Premise](/pt/docs/on-premise)
- [On-premise offline e CLI](/pt/docs/on-premise-offline)
- [Cadeia de Licenças e Delegação](/pt/docs/license-chain)
- [Subscrição e Licenciamento](/pt/docs/subscription-licensing)
