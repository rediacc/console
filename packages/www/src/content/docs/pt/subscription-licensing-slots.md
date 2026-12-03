---
title: "Slots de Máquina e Clusters"
description: "Como as licenças flutuantes reivindicam e libertam slots de máquina, em que a emissão difere da renovação e como os clusters são medidos."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: pt
sourceHash: "269718fb6a1bbdc9"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Slots de Máquina e Clusters

Cada licença flutuante abrange uma máquina. O servidor de contas acompanha as máquinas que detêm um slot e recusa acrescentar capacidade além da subscrição. O número de licenças por plano está na [página de preços](/pt/pricing).

## Como um slot é mantido

Uma máquina reivindica um slot quando uma licença de repositório é emitida para ela. O slot é mantido durante 5 horas depois da última emissão nessa máquina e é então libertado por si. Um único slot pode, por isso, abranger várias máquinas ao longo de um mês, desde que nem todas estejam a ser aprovisionadas ao mesmo tempo.

O limite vem da subscrição, pelo que uma contagem negociada produz efeito assim que é definida.

## A emissão bloqueia, a renovação não

- **Emitir uma licença nova pára no limite.** Com todos os slots ocupados, o pedido falha com `MAX_MACHINES_REACHED` e nada é aprovisionado.
- **Renovar uma licença existente nunca pára.** Uma máquina que renova enquanto todos os slots estão ocupados continua a funcionar, e o seu slot é assinalado como acima do limite. A marca aparece no portal em Settings > Usage > Machine slots e no `rdc plan status`, e desaparece quando a máquina volta a estar dentro do limite.

Uma máquina que renova uma licença que já tem não é capacidade nova, e recusá-la pararia os backups numa infraestrutura que já estava paga.

## Emissões mensais de licenças de repositório

A página de utilização do portal e o `rdc plan status -m <machine>` mostram a contagem do mês civil atual (UTC). A contagem inclui as primeiras emissões e as atualizações que devolvem uma licença recém-assinada. As tentativas falhadas e as entradas de lote inalteradas não são contadas.

## Clusters

O clustering é vendido através de parceiros como parte de um acordo Enterprise. Não é uma opção de autosserviço.

1. **Um nó é uma máquina.** Um cluster não tem identidade de licenciamento. Cada nó conta como uma máquina autónoma.
2. **Sem partilha.** Um nó reivindica o seu próprio slot na primeira vez que um repositório é colocado nele, com a mesma retenção de 5 horas.
3. **Construir é gratuito, colocar é medido.** Criar o cluster, juntar nós e levantar o plano de controlo não usam slots. A medição começa quando um repositório chega a um nó.
4. **Um fork de cluster mede de novo.** Cada repositório de um cluster com fork recebe a sua própria licença na primeira utilização. Migrar um repositório entre máquinas mantém a sua licença.
5. **A renovação continua flexível.** Um cluster que cresceu além da sua contagem continua a funcionar e reporta os seus nós acima do limite. Acrescentar um nó continua a parar no limite.

As contagens de ativação dos clusters são acordadas na encomenda. Consulte [Contacto](/pt/contact) para iniciar essa conversa.

## Relacionado

- [Subscrição e Licenciamento](/pt/docs/subscription-licensing)
- [Renovação de licenças nas máquinas](/pt/docs/subscription-licensing-renewal)
