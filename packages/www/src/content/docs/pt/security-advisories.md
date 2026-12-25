---
title: Avisos de Segurança
description: Como os avisos de segurança chegam a uma equipa, como a exposição é verificada, quem aprova uma correção e como controlar o que é recebido.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: pt
sourceHash: "07c071a3bfbb96a4"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Avisos de segurança

O Rediacc vigia fontes públicas de vulnerabilidades, seleciona as entradas que importam e entrega-as a cada equipa como um caso. Um caso regista se os contentores da equipa estão afetados, quem está a tratar dele e qual a correção escolhida e aprovada.

## Fontes e o feed selecionado

- **Os registos de origem** vêm da base de dados OSV e da lista Known Exploited Vulnerabilities da CISA. Uma fonte que não pode ser alcançada é mostrada como não obtida desde uma determinada hora, nunca como limpa.
- **Os avisos selecionados** são as entradas publicadas pelo Rediacc: componentes e versões afetados, uma sonda de exposição, um prompt de correção, uma gravidade e uma marca de exploração conhecida. Chegam como um feed assinado, e a assinatura de cada entrada é verificada antes de ser usada.

As instalações isoladas da rede importam um ficheiro de feed com `rdc advisory import <file>`.

## Preferências

O cartão **Security advisories** nas definições define uma gravidade mínima, os componentes a ignorar e se se recebem difusões. Uma difusão vai para todas as equipas porque a afetação é desconhecida até ser verificada. Chega por omissão ao proprietário e aos administradores da equipa, e cada utilizador pode optar por não a receber. As equipas com etiquetas de stack recebem também os avisos correspondentes ([Operações Agênticas](/pt/docs/agentic-operations#stack-labels)).

## O quadro de casos

O `/account/advisories` lista os casos de uma equipa com a gravidade, o estado, os repositórios e vereditos afetados, quem detém a reivindicação, o chat partilhado e as perguntas pendentes.

| Ação | Efeito |
|---|---|
| **Verificar agora** | Executa a verificação de exposição |
| **Corrigir com IA** | O clique de consentimento que inicia o modelo no fornecedor do próprio membro |
| **Assumir** | Marca o membro como a tratar do caso; os outros veem quem o detém e juntam-se ao chat |
| **Ignorar**, **Adiar** | Fecha o caso com um motivo, ou oculta-o durante 1, 7 ou 30 dias |

## Verificação de exposição

O `rdc advisory check <advisory-id> [<repo-ref>...]` executa a sonda do aviso sobre os contentores, sem chamar nenhum modelo, e atribui a cada contentor um veredito: exposto, vulnerável mas inalcançável, não afetado ou desconhecido (nunca tratado como seguro). Consulte [Avisos de segurança: verificações e correções](/pt/docs/security-advisories-fixes#exposure-check).

## Estratégias de correção

As [estratégias](/pt/docs/security-advisories-fixes#strategies) estão definidas, cada uma com a sua perda de dados indicada. O cartão de pergunta que as oferece está planeado e ainda não está ligado.

## Aprovações

Hoje o assistente trabalha no chat do caso como em qualquer outro chat: pergunta antes de alguns passos, e outros passos podem correr sem perguntar ([Chat do assistente](/pt/docs/ai-console#assistant-chat)). Planeado e ainda não ligado: um administrador da equipa responde sobre a estratégia, o âmbito da aprovação e cada escolha com perda de dados, e a primeira resposta prevalece e fica guardada com o nome de quem respondeu.

Assim que isso estiver ligado, uma aprovação abrange um único passo, todos os passos seguros para os dados da estratégia escolhida num repositório, a mesma estratégia em todos os repositórios afetados, ou uma autorização permanente para os passos seguros do aviso em repositórios indicados. Uma aprovação fica associada ao plano, pelo que um plano diferente precisa da sua própria, e expira ao fim de 24 horas. Um passo que pode perder dados nunca é pré-aprovado: pergunta quando corre e nenhuma autorização o dispensa.

### Aprovar a partir de um alerta

1. Abra o alerta, que leva a `/account/approve/` com o pedido.
2. Leia o plano, mostrado antes de se perguntar o que quer que seja.
3. Aprove com uma passkey associada a esse pedido. Sem passkey, usam-se a sessão iniciada e uma verificação de step-up.

A mesma página aprova comandos levantados pela CLI, com um código de correspondência. Aprove apenas quando coincidir com o código mostrado onde o comando correu. Um pedido expirado não pode ser aprovado.

## Curadoria (root)

O `/account/admin/advisories` é a página de autoria da instalação root. Lista os registos de origem, edita os avisos selecionados, pré-visualiza-os face a fixtures de sondas e publica-os ou retira-os. O **Redigir com IA** usa créditos do Rediacc. Uma marca de difusão abre um caso para todas as equipas.

## Relacionado

- [Avisos de segurança: verificações e correções](/pt/docs/security-advisories-fixes)
- [Operações Agênticas](/pt/docs/agentic-operations)
- [Segurança dos agentes de IA](/pt/docs/ai-agents-safety)
