---
title: Detalhes da execução no portal
description: A página de uma execução, com estado, autor, duração, passos e saída, e os botões Executar novamente e Executar agora.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: pt
sourceHash: "b631255504a41703"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Detalhes da execução no portal

Cada execução guardada tem uma página em **/account/console/runs/:runId**, que se alcança pelo link **Detalhes do job** numa linha de [Execuções](/pt/docs/portal-runs). O título diz "comando em máquina", com o ID da execução em letra pequena logo abaixo.

## Configuração bloqueada

A saída de uma execução é encriptada com a chave de configuração da organização. Enquanto a configuração está bloqueada, a página mostra apenas um cadeado e **Desbloqueie para ver esta execução**, com o pedido de desbloqueio. Nada da execução é lido nem desenhado antes do desbloqueio, porque até o comando e o estado revelariam o que foi executado.

## Dados e passos

Depois de desbloqueada, um cartão lista:

- **Estado**, como texto e como selo.
- **Executada por**, o utilizador com sessão iniciada ou um colega de equipa.
- **Início**, na hora local do navegador.
- **Duração**, ou **Em andamento** enquanto a execução continua.
- **Código de erro**, para uma execução que falhou.

Uma execução que reportou passos cronometrados ganha um cartão **Passos** com o tempo de cada um.

## Saída

O cartão **Saída** mostra os últimos 8 KB do que a execução imprimiu. Quando a saída era maior, uma linha avisa que só os últimos 8 KB aparecem. Uma execução que não imprimiu nada diz **Nenhuma saída foi registrada.**, e uma saída que não abre com a chave atual avisa isso em vermelho.

## Tarefa em direto

Uma execução desanexada que ainda está a decorrer ganha uma secção **Tarefa em direto**, que acompanha a tarefa na máquina dela, com os passos e o log. Uma execução terminada nunca consulta o executor, para que uma máquina que já não conhece a tarefa não transforme uma resposta guardada em erro.

## Executar novamente e Executar agora

**Executar novamente** escreve no Terminal a linha de comando guardada e não executa nada, por isso todas as verificações habituais continuam a valer quando se prime Enter. As opções que o mascaramento de segredos removeu ficam vazias e aparecem em **Introduza novamente**, e as opções que esta versão já não tem são descartadas e também citadas. O botão espera que a execução responda e fica desativado, com o motivo, quando o comando deixou de existir.

**Executar agora** só aparece para o autor da execução, e apenas para um comando que não seja destrutivo e não tenha tido argumento mascarado. Um clique envia os argumentos guardados e abre a página da nova execução. Numa execução iniciada pelo assistente, aparece **Abrir a conversa** no lugar.

## Execuções indisponíveis

Uma execução apagada após 30 dias, que nunca existiu ou que pertence a uma equipa que quem consulta não pode ver recebe uma única página neutra: **Esta execução não está disponível. As execuções são guardadas durante 30 dias.** com um link de volta para Execuções. A resposta é a mesma em cada caso, por isso não revela nada sobre as execuções de outra equipa. Uma leitura que falha por outro motivo mostra uma frase e **Recarregar**, que apenas lê de novo.
