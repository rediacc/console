---
title: "Renovação e Auditoria em Ambiente Isolado"
description: "Renove um certificado de delegação sem acesso de saída, detete certificados partilhados e configure o e-mail dos servidores on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: pt
sourceHash: "a7904568d5665bf8"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Renovação e Auditoria em Ambiente Isolado

Uma instalação on-premise sem acesso HTTPS de saída renova o seu certificado de delegação através de um ficheiro assinado movido à mão. As mesmas verificações da cadeia permitem ao Rediacc aperceber-se de que um certificado foi partilhado.

## Renovar um certificado offline

1. Na página de administração on-premise, selecione **Download renewal request**. O ficheiro contém a posição local na cadeia e é assinado pela instalação.
2. Mova o ficheiro para uma máquina com acesso ao portal, por USB ou e-mail encriptado.
3. No portal, em **/account/delegation-certs**, selecione **Upload renewal request** e escolha o ficheiro.
4. Transfira o novo certificado e mova-o de volta para o servidor on-premise.
5. Carregue-o na página de administração on-premise.

O servidor a montante recusa um pedido com mais de 7 dias, assinado por uma chave diferente da do certificado ativo, ou sem certificado ativo para renovar. Um pedido recusado por incompatibilidade da cadeia é um fork detetado (abaixo). Um pedido recusado deixa o certificado atual em vigor.

A instalação continua a emitir licenças enquanto o ficheiro está em trânsito. Quando o novo certificado é carregado, a instalação aceita-o se ele se ligar a um ponto conhecido do registo local. Um certificado que esteja à frente da cadeia local, ou que discorde dela, é rejeitado com `chain-ahead` ou `chain-fork`. Não é preciso nenhum congelamento de escritas.

## Deteção de forks

Partilhar um certificado, ou executar dois servidores a partir de um, faz com que as suas cadeias divirjam. Na renovação, o servidor a montante compara a posição da cadeia comunicada com o seu próprio registo. Uma incompatibilidade é recusada com `CHAIN_FORK_DETECTED` e a sequência em que as cadeias divergiram. O certificado renovado continua a partir da cadeia legítima, pelo que as máquinas numa cópia divergente rejeitam novas licenças.

## Auditoria periódica

Os servidores on-premise podem verificar a integridade da cadeia sem renovar. O servidor a montante responde que é válida ou indica a primeira sequência em que as cadeias diferem. O predefinido é uma auditoria semanal, configurada com o endereço de auditoria a montante no ambiente on-premise.

## Transporte de e-mail

Um servidor on-premise envia o e-mail da conta (ligações mágicas, redefinições de palavra-passe, avisos de segurança) por um de dois transportes, escolhido no arranque com `EMAIL_TRANSPORT`.

| Transporte | Definições |
|---|---|
| `ses` (predefinido) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Qualquer servidor SMTP funciona, como Exchange, Postfix, SendGrid ou Mailgun. Os modelos são idênticos em todos os transportes.

## Relacionado

- [Certificados de delegação](/pt/docs/license-chain-delegation)
- [Cadeia de Licenças e Delegação](/pt/docs/license-chain)
- [Instalação On-Premise](/pt/docs/on-premise)
