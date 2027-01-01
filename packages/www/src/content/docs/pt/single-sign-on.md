---
title: "Início de sessão único e contas associadas"
description: "Iniciar sessão com Google, GitHub, Microsoft ou GitLab, através do fornecedor OpenID Connect da própria organização, ou através de SAML ou LDAP num servidor auto-alojado. Aborda também as contas associadas e como as sessões ficam ligadas a uma organização."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: pt
sourceHash: "df304669e9657c77"
sourceCommit: "fbef09a5c8b0dcd1f09f2dc2e49428a756dbec29"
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

Um e-mail sem conta cria uma, onde o registo está aberto, com o e-mail marcado como comprovado. Não é criada nenhuma conta a partir de um [país fechado](/pt/docs/installation#closed-countries). Num país onde a conta é apenas para uso profissional, um início de sessão social não cria nenhuma conta: o primeiro registo exige um endereço de e-mail e a confirmação do uso profissional. Numa instância em modo empresa, o registo está fechado e o início de sessão social fica desligado até o proprietário o ativar.

**Configurações** lista as contas associadas. Desassociar uma conta termina todas as sessões iniciadas por esse fornecedor. O único acesso que resta não pode ser desassociado, por isso primeiro junta-se uma palavra-passe ou outro fornecedor.

## O bloqueio de credenciais

Uma sessão iniciada com uma conta social não é uma sessão de credenciais. Um pedido para alterar a palavra-passe, registar uma passkey, configurar ou desativar a autenticação de dois fatores, alterar o e-mail, mexer nos dados de recuperação ou desassociar uma conta é recusado com 403 `LOCAL_FACTOR_REQUIRED` até a sessão provar um fator local. Um código novo do autenticador ou uma verificação de passkey na mesma sessão levanta o bloqueio durante 10 minutos. Uma ligação mágica ou uma palavra-passe não contam, e a prova de outra sessão não admite nada.

As sessões sociais terminam também 12 horas após o início de sessão, qualquer que seja a atividade.

## Sessões ligadas a uma organização

Cada sessão pertence a uma organização, escolhida no início de sessão. Com várias organizações e nenhuma indicada, a sessão liga-se à última utilizada.

- Um pedido que indica outra organização recebe 403 `ORG_SESSION_MISMATCH`, e o portal bloqueia qualquer armazenamento de configuração desbloqueado.
- Escolher outra organização no menu do espaço de trabalho do portal abre uma sessão nova ligada ao destino e termina a anterior. Uma sessão iniciada com uma conta social muda da mesma forma. Uma sessão do início de sessão único de uma organização não pode mudar, e uma organização que exige o seu próprio início de sessão responde 403 `SSO_REQUIRED` com o seu URL de acesso.
- Uma sessão revogada pelo servidor recebe 401 `SESSION_REBIND`. As sessões criadas antes desta ligação iniciam sessão mais uma vez.

A CLI transforma estas respostas em mensagens claras. Depois de uma delas, `rdc auth login` inicia sessão de novo, ou usa-se o URL de acesso da mensagem, e repete-se o comando.

## Início de sessão único de uma organização

Na nuvem da Rediacc, uma organização pode fazer com que as suas pessoas iniciem sessão através do seu próprio fornecedor OpenID Connect. O início de sessão único faz parte dos planos a partir do Professional.

1. Um proprietário ou administrador abre **Início de sessão único** no portal e introduz o emissor, o ID do cliente e o segredo do cliente do fornecedor.
2. O nome do URL de início de sessão, na mesma página, define o endereço onde se inicia sessão, `/account/login/<name>`.

A página também verifica os domínios da organização através de um registo TXT. O SCIM, nos planos a partir do Business, permite ao fornecedor de identidade adicionar e remover membros. Os seus tokens são criados através da API, porque o portal ainda não tem uma página para eles.

## SAML e LDAP num servidor auto-alojado

Um [servidor auto-alojado](/pt/docs/on-premise) pode fazer com que as pessoas iniciem sessão através do fornecedor SAML ou do diretório LDAP da própria empresa. A nuvem da Rediacc não oferece nenhum dos dois, e um servidor auto-alojado não oferece início de sessão social. O início de sessão único faz parte dos planos a partir do Professional.

O servidor lê as definições de ambos nas suas variáveis de ambiente. Se só estiverem definidas algumas das variáveis obrigatórias, o servidor não arranca e o registo indica o que falta. O ficheiro compose de `rdc server install` não passa estas variáveis, por isso cada uma das que são usadas é acrescentada à lista `environment` do respetivo serviço `web`.

**SAML** precisa de `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` e `PUBLIC_SITE_URL`. A página de início de sessão mostra então um botão que leva ao fornecedor. O fornecedor é configurado com estes valores:

| Definição no fornecedor | Valor |
|---|---|
| ID da entidade (audience) | `https://<server>/account/api/v1/auth/saml` |
| Endereço para a resposta (URL ACS) | `https://<server>/account/api/v1/auth/saml/acs` |
| Assinatura | É assinada a asserção, não apenas a resposta |
| Name ID | Persistente. Um endereço de e-mail ou um ID transitório é recusado. |
| Atributo | O endereço de e-mail, como `email` ou `mail` |

**LDAP** precisa de `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` e `LDAP_BASE_DN`. A ligação é sempre encriptada: `ldaps://`, ou `ldap://` com `LDAP_START_TLS=true`. `LDAP_CA_CERT` indica uma autoridade de certificação privada e `LDAP_USER_FILTER` substitui o filtro de pesquisa. Tem de conter `{username}`, caso contrário o servidor não arranca. O início de sessão é um pedido, `POST /account/api/v1/auth/ldap/login` com `username` e `password`. A página de início de sessão não tem um formulário para isso.

As regras são as mesmas para ambos:

- Só iniciam sessão os membros da organização do servidor, por isso uma pessoa nova é primeiro convidada.
- O primeiro início de sessão faz corresponder a um membro o endereço de e-mail vindo do fornecedor ou do diretório. Não pode ser possível às pessoas alterarem elas próprias esse endereço lá.
- Os inícios de sessão seguintes baseiam-se no ID permanente, por isso um novo nome ou endereço de e-mail não muda nada.
- A sessão termina 12 horas após o início de sessão e aplica-se [o bloqueio de credenciais](/pt/docs/single-sign-on#the-credential-lock).

## As identidades pertencem a um só servidor

Um servidor auto-alojado atribui a si próprio um id no primeiro início de sessão SAML ou LDAP, e cada identidade aí associada leva esse id. Uma identidade da nuvem da Rediacc nunca faz o início de sessão de ninguém num servidor auto-alojado, nem o contrário, mesmo quando ambos usam o mesmo fornecedor de identidade. Quem usa os dois tem duas contas separadas.
