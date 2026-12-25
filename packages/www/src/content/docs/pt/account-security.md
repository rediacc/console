---
title: Segurança da Conta e API
description: Métodos de início de sessão, tokens de API, sessões, o modelo de permissões e a autenticação da CLI.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: pt
sourceHash: "a28aac8898e51ee2"
sourceCommit: "20c819c694791599ccb0a976bf9ab52e60e914fe"
---

# Segurança da Conta e API

O Rediacc autentica as pessoas no portal, os scripts e os agentes através de tokens de API, e a CLI através de um fluxo de código de dispositivo. Três camadas de permissões decidem o que cada um pode fazer.

## Métodos de início de sessão

![Auth Flow](/img/account-auth-flow.svg)

- **Palavra-passe.** E-mail e palavra-passe.
- **Ligação mágica.** Uma ligação sem palavra-passe enviada por e-mail, válida durante 15 minutos.
- **Autenticação de dois fatores.** Uma aplicação de autenticação (TOTP) com códigos de recuperação. Com a 2FA ativa, o início de sessão exige a palavra-passe ou a ligação mágica e um código de 6 dígitos.
- **Contas associadas.** Uma conta Google, GitHub, Microsoft ou GitLab associada em **Configurações** inicia sessão sem palavra-passe. Uma sessão iniciada assim tem de provar um fator local, como um código da aplicação de autenticação, antes de alterar credenciais. Consulte [Início de sessão único e contas associadas](/pt/docs/single-sign-on).

Gira o perfil, a palavra-passe e a 2FA em [Atividade, sessões e definições](/pt/docs/account-security-activity).

Depois de a configuração da 2FA mostrar os códigos de backup, o botão `Guardei os meus códigos` regista que estão guardados. O botão **Confirmar códigos de recuperação** nas definições da conta faz o mesmo mais tarde. Gerar os códigos de novo apaga a confirmação, e a linha Os códigos de backup estão guardados da lista de verificação de segurança acompanha-a. Os proprietários e administradores de uma organização veem o estado de dois fatores dos membros em [Segurança da organização](/pt/docs/organization-security).

## Tokens de API

Os tokens de API autenticam operações máquina a máquina, como a ativação de licenças e as verificações de estado.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. Abra **Credenciais** no portal e selecione **+ Criar Token**.
2. Escolha os âmbitos e, opcionalmente, uma equipa.
3. Copie o token. O valor é mostrado uma única vez.

Um token fica associado ao endereço IP do seu primeiro pedido, pode ser restringido a uma equipa e é revogado quando o seu criador sai da organização.

### Quando o endereço IP muda

Um token é recusado a partir de qualquer endereço que não seja o seu, por exemplo depois de um fornecedor de internet atribuir um novo.

- **Terminal interativo com 2FA ativa.** A CLI pede o código de 6 dígitos, move o token para o novo endereço e repete o comando. Os códigos de recuperação não são aceites para uma mudança.
- **Scripts e CI.** O comando falha e indica duas soluções: executar uma vez qualquer comando `rdc` num terminal interativo, como `rdc auth status`, e introduzir o código, ou executar `rdc auth login`.
- **2FA desativada.** O token não pode ser movido. O `rdc auth login` emite um novo.
- **Códigos errados.** 5 códigos errados em 15 minutos bloqueiam a mudança, primeiro durante 5 minutos e depois o dobro do tempo de cada vez, até 1 hora. Após 4 bloqueios, o token não pode ser movido até ao próximo `rdc auth login`.

Cada mudança aparece no registo de atividade do portal com o endereço antigo e o novo.

## Iniciar sessão na CLI

```bash
rdc auth login
```

O comando mostra um código e um endereço como `/account/authorize`. Aprovar o código num navegador conclui o início de sessão, o que também funciona em máquinas sem ecrã. Para automação, passe um token com `rdc auth login --token -` ou defina `REDIACC_TOKEN`.

O [Armazenamento de Configuração](/pt/docs/config-storage) usa uma aprovação separada, associada à conta com sessão iniciada, que expira ao fim de 10 minutos. O [Modelo de Segurança](/pt/docs/security-model) explica quem pode ver o quê.

## Sessões

| Sessão | Duração | Renovação |
|---|---|---|
| Access | 15 minutos | Automática através da sessão de renovação |
| Refresh | 7 dias | Rodada a cada utilização |
| Elevated | 10 minutos | Exige nova autenticação |

As sessões elevadas protegem as ações sensíveis: alterações de palavra-passe e de e-mail, configuração da 2FA, transferências de propriedade e ações administrativas destrutivas.

## Camadas de permissões

![Permission Flow](/img/account-permission-flow.svg)

1. **Função de sistema.** Acesso à administração do sistema.
2. **Função na organização.** Owner, admin ou member.
3. **Função na equipa.** Team admin ou member. Os proprietários e administradores da organização dispensam as verificações de equipa.

Um pedido a um recurso de equipa tem de passar por todas as camadas aplicáveis.

## Agentes de IA

O `rdc` classifica cada invocação como humana ou de agente a partir de sinais do ambiente e da ascendência do processo. Os agentes recebem um conjunto reduzido de permissões, e cada decisão é gravada no registo de auditoria local da CLI, um ficheiro na máquina onde o `rdc` corre. Verifique o registo com `rdc config audit verify`. A matriz completa está em [Segurança e Salvaguardas dos Agentes de IA](/pt/docs/ai-agents-safety).

## Relacionado

- [Gestão de Conta](/pt/docs/account-management)
- [Atividade, sessões e definições](/pt/docs/account-security-activity)
- [Início de sessão único e contas associadas](/pt/docs/single-sign-on)
- [Modelo de Segurança](/pt/docs/security-model)
- [Canais de Lançamento](/pt/docs/release-channels)
