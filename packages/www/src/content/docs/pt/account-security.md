---
title: Segurança da Conta e API
description: Autenticação, tokens de API, gestão de sessão e o modelo de permissões.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: pt
sourceHash: "50cebe3f30df6018"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

### Autenticação

O Rediacc suporta vários métodos de autenticação:

![Auth Flow](/img/account-auth-flow.svg)

- **Password**: Início de sessão tradicional com e-mail e palavra-passe
- **Magic Link**: Início de sessão sem palavra-passe via link por e-mail (expiração em 15 minutos)
- **Autenticação de Dois Fatores (2FA)**: Baseada em TOTP com códigos de recuperação

Quando a 2FA está ativada, o início de sessão requer tanto a palavra-passe (ou magic link) como um código TOTP de 6 dígitos.

### Tokens de API

Os tokens de API autenticam operações máquina-a-máquina (ativação de licenças da CLI, verificações de estado).

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

**Âmbitos:**
- `license:read` -- Consultar estado de subscrição e licença
- `license:activate` -- Ativar máquinas e emitir licenças de repositório
- `subscription:read` -- Ler detalhes da subscrição

**Funcionalidades de segurança:**
- Vinculação a IP: um token só vale para o endereço IP do seu primeiro pedido; um endereço novo exige uma verificação TOTP ou um novo início de sessão (ver abaixo)
- Âmbito de equipa: os tokens podem ser restritos a uma equipa específica
- Revogação automática: os tokens são revogados quando o criador é removido da organização

Criar um token:
```bash
# Via portal: API Tokens > Create
# O valor do token é apresentado uma única vez -- guarde-o em segurança
```

#### Quando o endereço IP muda

Um token vinculado a um endereço IP é recusado a partir de qualquer outro, por exemplo quando o fornecedor de Internet atribui um endereço novo. A CLI trata da transferência:

- **Terminal interativo, 2FA ativa**: a CLI pede o código de 6 dígitos da app de autenticação, transfere o token para o novo endereço e executa o comando de novo. Os códigos de recuperação não servem para uma transferência.
- **Scripts e CI (sem terminal)**: o comando falha e indica as duas soluções: executar uma vez qualquer comando `rdc` num terminal interativo (por exemplo, `rdc auth status`) e introduzir o código, ou executar `rdc auth login`.
- **2FA desativada**: o token não pode ser transferido. `rdc auth login` emite um novo e, com a 2FA ativa, a próxima transferência só precisa de um código.
- **Códigos errados**: 5 códigos errados em 15 minutos bloqueiam a transferência, primeiro durante 5 minutos e depois o dobro de cada vez, até 1 hora. Após 4 bloqueios, a transferência fica desativada para esse token até ao próximo `rdc auth login`.
- **Os tokens de executor** com vinculação a IP `unbound` ou `cloudflare` não são afetados.

Cada transferência aparece no registo de atividade do portal, com o endereço antigo e o novo.

### Fluxo de Código de Dispositivo

A CLI pode autenticar em máquinas sem interface gráfica usando o fluxo de código de dispositivo:

![Device Code Flow](/img/account-device-code-flow.svg)

```bash
rdc auth login
# Apresenta: Enter code XXXX-XXXX-XX at https://www.rediacc.com/account/authorize
# Após aprovação, a CLI recebe as credenciais automaticamente
```

A associação de uma configuração ao [Armazenamento de Configuração](/en/docs/config-storage) usa um pedido separado, que também passa pelo servidor da conta. Esse pedido fica associado à conta com que o CLI iniciou sessão, a ligação mantém os seus segredos depois do `#` para que não fiquem nos registos do servidor, e o utilizador introduz na página de aprovação um código de emparelhamento mostrado no terminal. O pedido expira ao fim de 10 minutos.

### Armazenamento de Configuração

Para configuração encriptada e sincronizada com o servidor, consulte [Armazenamento de Configuração](/en/docs/config-storage) para o guia completo. O armazenamento de configuração utiliza:
- Uma chave da organização que o servidor nunca detém, pelo que nunca desencripta uma configuração
- Chaves de desbloqueio (passkeys com PRF e um código de recuperação) que abrem a configuração, e chaves de aprovação (qualquer passkey) que aprovam comandos perigosos
- Tokens rotativos com rotação por pedido

A página [Modelo de Segurança](/pt/docs/security-model) explica quem pode ver o quê, como as chaves são delimitadas, como os comandos são aprovados e o que é recuperável.

### Segurança de Sessão

| Tipo de Token | Duração | Armazenamento | Renovação |
|---------------|---------|---------------|-----------|
| Token de Acesso (JWT) | 15 minutos | Cookie HttpOnly | Automática via token de renovação |
| Token de Renovação | 7 dias | Cookie HttpOnly | Rotativo em cada uso |
| Sessão Elevada | 10 minutos | Lado do servidor | Despoletada por reautenticação |

As sessões elevadas são necessárias para operações sensíveis: alterações de palavra-passe, alterações de e-mail, configuração de 2FA, transferências de propriedade e ações administrativas destrutivas.

### Modelo de Permissões

O Rediacc utiliza três camadas de permissões independentes:

![Permission Flow](/img/account-permission-flow.svg)

**Camada 1: Função de Sistema** -- Determina o acesso aos endpoints de administração do sistema.

**Camada 2: Função de Organização** -- Controla o que um utilizador pode fazer dentro da sua organização (proprietário, administrador, membro).

**Camada 3: Função de Equipa** -- Delimita o acesso a recursos específicos de equipa (team_admin, member). Os proprietários e administradores da organização ignoram as verificações de função de equipa.

Cada pedido de API passa por todas as camadas aplicáveis em sequência. Um pedido a um endpoint com âmbito de equipa deve satisfazer a autenticação de sessão, a adesão à organização e o acesso à equipa.

### Canais de Atualização

A CLI suporta dois canais de lançamento:
- **edge** (predefinido): Produção com implementação contínua, atualizado a cada fusão para main
- **stable**: Promovido a partir do edge após um período de 7 dias; escolha este para uma cadência de atualização conservadora

```bash
rdc update --channel stable    # Mudar para stable
rdc update --channel edge      # Voltar para edge
rdc update --status            # Mostrar canal atual
```

### Postura de Segurança da CLI para Agentes de IA

Os agentes de codificação que invocam o `rdc` são uma superfície de ameaça real, pelo que os tratamos como um principal separado. Cada invocação do `rdc` é classificada no arranque como **human** ou **agent** com base em sinais de ambiente (CLAUDECODE, GEMINI_CLI, COPILOT_CLI, CURSOR_TRACE_ID, REDIACC_AGENT) e uma travessia da árvore de processos `/proc` do Linux. A deteção é de melhor esforço. Um wrapper determinado pode falsificar variáveis de ambiente, razão pela qual a ancestralidade importa. Os agentes recebem um conjunto de permissões reduzido: as mutações de configuração sensíveis requerem o knowledge-gate (`--current <old>`), `rdc config edit` (interativo, `--apply`, `--reveal`) é recusado sem qualquer substituição, e `--reveal` em qualquer comando de exibição está bloqueado. Um agente só age onde a adesão explícita de um humano e o teto de política o permitem ambos ([Segurança de Agentes de IA](/pt/docs/ai-agents-safety)). Cada decisão (permitir, recusar ou conceder `--reveal`) escreve uma linha JSONL encadeada por hash em `~/.config/rediacc/audit.log.jsonl`. Execute `rdc config audit verify` para verificar a integridade da cadeia.

Consulte [Segurança e Salvaguardas de Agentes de IA](/en/docs/ai-agents-safety) para a matriz completa do que os agentes podem e não podem fazer, exemplos práticos do knowledge-gate e a mecânica de substituição de âmbito.


### Atividade e Sessões

A página Atividade em **/account/activity** responde a quem fez o quê na conta e a partir de onde. Lista as sessões iniciadas com o respetivo endereço IP e dispositivo, cada uma com um controlo **Revogar**, e **Revogar outras sessões** para todas menos a atual. Abaixo das sessões está o histórico de eventos, com o filtro de tipo, a origem e o autor de cada evento e **Ver detalhes** para o registo completo.

O histórico é pessoal ou organizacional. O pessoal mostra apenas os eventos do próprio membro. O da organização mostra os eventos de todos os membros para proprietários e administradores, e um seletor de âmbito restringe-o à equipa atual ou a todas as equipas.

### Definições da Conta

O separador Conta da caixa de definições, em **/account/settings**, contém os dados de início de sessão do próprio membro. Um resumo de segurança mostra o número de sessões ativas e o evento de segurança mais recente, com uma ligação para a Atividade. A página abrange depois:

- **Perfil.** O nome da empresa e o e-mail da conta, com as alterações de e-mail verificadas por correio.
- **Nome a apresentar.** Uma alteração é submetida com um motivo e só produz efeito depois de um administrador a aprovar. Um pedido pendente ou rejeitado é mostrado com a respetiva nota.
- **Palavra-passe.** Altere a palavra-passe atual ou defina uma numa conta que só inicia sessão com ligações mágicas.
- **Autenticação de dois fatores.** Ative uma aplicação de autenticação ou desative-a confirmando um código de verificação.
- **Relatórios de feedback.** Se os relatórios de falhas enviados pela CLI são partilhados com os administradores da organização e se a consola se oferece para enviar um relatório de erro quando um problema do Rediacc causa uma falha.
