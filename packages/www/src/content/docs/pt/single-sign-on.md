---
title: "Início de sessão único e contas associadas"
description: "Iniciar sessão com Google, GitHub, Microsoft ou GitLab, associar essas contas a uma única conta Rediacc e como as sessões ficam ligadas a uma organização."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: pt
sourceHash: "8e3fac202dd4dc98"
sourceCommit: "47659c6c80c69b7d26dbb7e2e50c4ee974a79f8a"
---

# Início de sessão único e contas associadas

O início de sessão social permite entrar no portal com uma conta Google, GitHub, Microsoft ou GitLab já existente. Está disponível em todos os planos. Um fornecedor só aparece na página de início de sessão quando o servidor o tem configurado.

## Início de sessão social

1. Escolha **Continuar com** um fornecedor na página de início de sessão.
2. O fornecedor pede o consentimento e regressa ao Rediacc.
3. Uma breve página de confirmação em **/account/sso/continue** conclui o início de sessão.

Cada fornecedor tem de garantir o endereço de e-mail, e uma conta que não o consiga é recusada:

- **Google.** O e-mail tem de estar verificado.
- **GitHub.** A conta precisa de um e-mail principal verificado e de pelo menos 7 dias de existência.
- **Microsoft.** São aceites contas pessoais e profissionais. Uma conta é identificada pelo inquilino e pelo id do objeto, por isso a mesma pessoa em dois inquilinos conta como duas contas.
- **GitLab.** O e-mail tem de estar confirmado em gitlab.com.

Uma conta é identificada pelo id estável do fornecedor e nunca pelo e-mail, por isso mudar o e-mail no fornecedor não altera a conta Rediacc que se abre.

## Associar a uma conta existente

Quando o e-mail do fornecedor corresponde a uma conta Rediacc existente, nada é associado automaticamente. A associação só se conclui após um destes passos:

- O navegador já tem uma sessão dessa conta.
- É introduzido um código de 6 dígitos enviado para o e-mail da conta.

Um e-mail sem conta cria uma, onde o registo está aberto, com o e-mail marcado como comprovado. Não é criada nenhuma conta a partir de um [país fechado](/pt/docs/installation#países-fechados). Num país onde a conta é apenas para uso profissional, um início de sessão social não cria nenhuma conta: o primeiro registo exige um endereço de e-mail e a confirmação do uso profissional. Numa instância em modo empresa, o registo está fechado e o início de sessão social fica desligado até o proprietário o ativar.

**Configurações** lista as contas associadas. Desassociar uma conta termina todas as sessões iniciadas por esse fornecedor. O único acesso que resta não pode ser desassociado, por isso primeiro junta-se uma palavra-passe ou outro fornecedor.

## O bloqueio de credenciais

Uma sessão iniciada com uma conta social não é uma sessão de credenciais. Um pedido para alterar a palavra-passe, registar uma passkey, configurar ou desativar a autenticação de dois fatores, alterar o e-mail, mexer nos dados de recuperação ou desassociar uma conta é recusado com 403 `LOCAL_FACTOR_REQUIRED` até a sessão provar um fator local. Um código novo do autenticador ou uma verificação de passkey na mesma sessão levanta o bloqueio durante 10 minutos. Uma ligação mágica ou uma palavra-passe não contam, e a prova de outra sessão não admite nada.

As sessões sociais terminam também 12 horas após o início de sessão, qualquer que seja a atividade.

## Sessões ligadas a uma organização

Cada sessão pertence a uma organização, escolhida no início de sessão. Com várias organizações e nenhuma indicada, a sessão liga-se à última utilizada.

- Um pedido que indica outra organização recebe 403 `ORG_SESSION_MISMATCH`, e o portal bloqueia qualquer armazenamento de configuração desbloqueado.
- Escolher outra organização no menu do espaço de trabalho do portal abre uma sessão nova ligada ao destino e termina a anterior. Uma sessão social não pode mudar, e uma organização que exige o seu próprio início de sessão responde 403 `SSO_REQUIRED` com o seu URL de acesso.
- Uma sessão revogada pelo servidor recebe 401 `SESSION_REBIND`. As sessões criadas antes desta ligação iniciam sessão mais uma vez.

A CLI transforma estas respostas em mensagens claras. Depois de uma delas, `rdc auth login` inicia sessão de novo, ou usa-se o URL de acesso da mensagem, e repete-se o comando.
