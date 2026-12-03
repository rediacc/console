---
title: Janela Autónoma e Chave da Máquina
description: Deixe o agente do Rediacc continuar a trabalhar sem ninguém presente, durante uma janela fixa ou com uma chave de máquina permanente, e os riscos de cada opção.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: pt
sourceHash: "a72ea4f03ce4025c"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Por omissão, nada acontece nas máquinas de uma equipa enquanto não estiver ninguém presente. Um administrador da equipa pode permitir que o agente continue a trabalhar sem supervisão durante uma janela fixa, e um proprietário da organização pode, em alternativa, optar por uma chave de máquina permanente. Ambas se aplicam apenas a correções automáticas seguras ([Operações Agênticas](/pt/docs/agentic-operations#findings)).

## Abrir uma janela

1. Ao desbloquear, um administrador da equipa assinala **Let the agent work while no one is here**.
2. Assinale primeiro a caixa de perigo. Começa por assinalar, e a aceitação fica registada com a versão do texto, a hora, o utilizador e a organização. Uma nova versão do texto volta a perguntar antes da utilização seguinte.
3. Escolha 8, 12 ou 24 horas.

Durante a janela:

- O executor mantém a chave de configuração apenas em memória, nunca em disco, até a janela terminar.
- Executa as verificações no intervalo da equipa e aplica apenas correções automáticas seguras.
- Todas as outras correções, todas as estratégias de aviso e todas as escolhas que possam perder dados aguardam como cartão de pergunta no chat automatizado, e os administradores da equipa recebem um aviso e um alerta.
- O executor reporta de 2 em 2 minutos. Uma janela silenciosa durante 10 minutos é marcada como parada, abre-se uma deteção de agente parado, e o administrador que a abriu e os administradores da equipa são alertados.

## Fim da janela

O executor não inicia trabalho novo e pede ao administrador que abriu a janela que escolha uma de duas respostas. Continue permite que a tarefa em curso termine durante no máximo 2 horas e depois remove o contentor. Remove now remove-o de imediato. Em ambos os casos, a chave é descartada e o histórico de chat do agente é mantido.

## Riscos

Enquanto ninguém vigia, o agente pode parar um serviço, eliminar dados que uma correção toque ou aplicar uma alteração errada. O Rediacc usa IA, e a IA pode cometer erros. Os Termos do Rediacc aplicam-se a tudo o que o agente fizer numa janela.

Os passos que implicam perda de dados nunca são abrangidos por uma janela, uma permissão ou uma concessão. Cada um faz a sua própria pergunta quando é executado. O modo permanece desativado em todas as instalações até o texto de consentimento em vigor ser marcado como revisto pelo Rediacc, e até lá a opção fica desativada com esse motivo.

## A chave de máquina permanente

Um proprietário da organização pode optar por uma chave guardada na máquina que desbloqueia uma cópia da chave da organização para verificações autónomas sem janela. Tem o mesmo limite de correções automáticas seguras e a mesma barreira de revisão.

O texto de perigo é mais rigoroso: até ser revogada, a chave na máquina pode ler todas as configurações da organização. A aceitação é registada em separado, e a chave é listada com um botão **Revoke**. Uma chave roubada é uma violação, e o proprietário é informado através do aviso de violação. Ative-a apenas numa máquina de confiança física e administrativa.

## Relacionado

- [Operações Agênticas](/pt/docs/agentic-operations)
- [Avisos de Segurança](/pt/docs/security-advisories)
- [Modelo de segurança](/pt/docs/security-model)
