---
title: Execuções do portal
description: A página Execuções, com todos os comandos executados nas máquinas da organização, os chips de filtro, a barra de passos e o link para os detalhes de cada execução.
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: pt
sourceHash: "41c233d3f61b1471"
sourceCommit: "d86b56316d33410a7b2c8044bcf09199594ab3aa"
---

# Execuções do portal

Execuções é o histórico de comandos, em **/account/console/runs**. Cada comando que o executor da organização executa deixa uma linha, por isso a página não precisa que se indique nenhuma máquina. Uma execução com falha e uma que terminou de imediato aparecem na lista como qualquer outra.

## Chips de filtro

Quatro chips restringem a lista. Apenas um fica ativo de cada vez, e trocar de chip faz a lista recomeçar da execução mais recente:

- O primeiro chip mostra as execuções iniciadas pelo utilizador com sessão iniciada. Vem selecionado ao abrir a página.
- **Equipe** mostra as execuções da equipa do utilizador.
- **Em andamento** mostra as execuções que ainda estão a decorrer.
- **Com falha** mostra as execuções que terminaram em falha.

A caixa de texto acima da tabela filtra as linhas carregadas por comando, máquina ou repositório.

## A lista de execuções

As linhas vêm da mais recente para a mais antiga, com 25, 50 ou 100 por página, e percorrem-se com **Anterior** e **Seguinte**. A página não mostra um total, porque contar todas as execuções da organização custaria mais do que a lista vale. A página atual é lida de novo a cada poucos segundos, e assim uma linha em andamento acompanha o executor sem recarregar.

Cada linha mostra:

- **Comando**, o caminho do comando, por exemplo uma execução de `repo up`.
- **Máquina**, onde foi executada, vazia para uma execução que não indicou nenhuma.
- **Estado**, como um selo: Em andamento, Desanexada, Concluída, Avisos, Com falha, Cancelada ou Perdida. Perdida quer dizer que o executor deixou de reportar a execução, por isso o resultado é desconhecido.
- **Iniciado**, como tempo relativo.
- **Passos**, uma barra empilhada para uma execução que reportou passos cronometrados. Ao abri-la, os passos aparecem do mais lento para o mais rápido.
- **Detalhes do job**, um link para a [página própria da execução](/pt/docs/portal-run-detail).

Quando nenhuma execução combina com o chip e o texto, a tabela avisa em vez de mostrar linhas. As execuções são guardadas durante 30 dias e depois apagadas, por isso o histórico mais antigo não é listado.
