---
title: Janela Autónoma e Chave da Máquina
description: Deixe o agente do Rediacc continuar a trabalhar sem ninguém presente, durante uma janela fixa ou com uma chave de máquina, e os riscos de cada opção.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: pt
sourceHash: "a90549edbe4dcd1a"
sourceCommit: "ad1f34d80f1620aa8fa9c49de96d59e6d4c5e49d"
---

Por omissão, nada acontece nas máquinas de uma equipa enquanto não estiver ninguém presente. Um administrador da equipa pode permitir que o agente continue a trabalhar sem supervisão durante uma janela fixa, e um proprietário da organização pode, em alternativa, optar por uma chave de máquina, que funciona no máximo durante 30 dias. Ambas se aplicam apenas a correções automáticas seguras ([Operações Agênticas](/pt/docs/agentic-operations#findings)).

## Abrir uma janela

1. Ao desbloquear, um administrador da equipa assinala **Deixar o agente trabalhar quando não houver ninguém**.
2. Escolha 8, 12 ou 24 horas.
3. Leia o aviso abaixo e assinale a respetiva caixa. Começa por assinalar, e a janela só se abre depois de assinalada. A aceitação fica registada com a versão do texto, a hora, o utilizador e a organização. Uma nova versão do texto volta a perguntar antes da utilização seguinte.

Durante a janela:

- O executor abre na própria memória de trabalho as máquinas e os repositórios aprovados, a chave SSH e as definições da configuração ([detalhes](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). A aprovação fica selada no servidor de conta até expirar.
- Executa as verificações no intervalo da equipa e aplica apenas correções automáticas seguras.
- Todas as outras correções e todas as escolhas que possam perder dados aguardam como cartão de pergunta no chat automatizado, e os administradores da equipa recebem um aviso e um alerta.
- O executor reporta de 2 em 2 minutos. Uma janela silenciosa durante 10 minutos é marcada como parada, abre-se uma deteção de agente parado, e o administrador que a abriu e os administradores da equipa são alertados.

## Fim da janela

O executor não inicia trabalho novo e pede ao administrador que abriu a janela que escolha uma de duas respostas. **Continuar até a tarefa atual terminar (no máximo 2 horas)** permite que a tarefa em curso continue até estar concluída, no máximo até a aprovação expirar, e depois remove o contentor. **Remover o contentor agora** remove-o de imediato. Quando o trabalho termina, o executor descarta as partes abertas da configuração. O histórico de chat do agente é mantido.

## Riscos

Enquanto ninguém vigia, o agente pode parar um serviço, eliminar dados que uma correção toque ou aplicar uma alteração errada. O Rediacc usa IA, e a IA pode cometer erros. Os Termos do Rediacc aplicam-se a tudo o que o agente fizer numa janela.

Os passos que implicam perda de dados nunca são abrangidos por uma janela, uma permissão ou uma concessão. Cada um faz a sua própria pergunta quando é executado. O modo permanece desativado em todas as instalações até o texto de consentimento em vigor ser marcado como revisto pelo Rediacc, e até lá a opção fica desativada com esse motivo.

## A chave de máquina

Um proprietário da organização pode optar por uma chave guardada numa máquina, para verificações autónomas sem janela. Abre as máquinas e os repositórios aprovados, a chave SSH e as definições da configuração, e não detém a chave da organização. Tem o mesmo limite de correções automáticas seguras e a mesma barreira de revisão.

O texto de perigo é mais rigoroso: até ser revogada ou expirar (ao fim de 30 dias no máximo), a chave na máquina pode abrir as máquinas e os repositórios aprovados com os seus segredos. A aceitação é registada em separado, e a chave é listada com um botão **Revogar**. Uma chave roubada é uma violação, e o proprietário é informado através do aviso de violação. Ative-a apenas numa máquina de confiança física e administrativa.

## Relacionado

- [Operações Agênticas](/pt/docs/agentic-operations)
- [Avisos de Segurança](/pt/docs/security-advisories)
- [Modelo de segurança](/pt/docs/security-model)
