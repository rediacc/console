---
title: "Slots de Máquina e Clusters"
description: "Como as licenças flutuantes reivindicam e libertam slots de máquina, quantas máquinas diferentes uma licença abrange num mês, em que a emissão difere da renovação e como os clusters são medidos."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: pt
sourceHash: "dcc886e5a8c9e94f"
sourceCommit: "d70e522df19cda3102569ac14254f1ff060e34b5"
---

# Slots de Máquina e Clusters

Cada licença flutuante abrange uma máquina de cada vez. O servidor de contas acompanha as máquinas que detêm um slot e recusa acrescentar capacidade além da subscrição. O número de licenças por plano está na [página de preços](/pt/pricing).

## Como um slot é mantido

Uma máquina detém um slot enquanto cria, copia, move ou restaura um servidor, ou renova a licença de um servidor em execução, e durante as 5 horas seguintes. Cada uma dessas operações reinicia as 5 horas, e depois o slot é libertado por si. Uma atualização de licença que não altera nada, porque todas as licenças da máquina continuam válidas, não detém nenhum slot. Fora desses momentos, um servidor em execução não detém nenhum slot, e continua a funcionar em qualquer caso. Um único slot pode, por isso, servir várias máquinas num mês, uma de cada vez, dentro do limite mensal descrito abaixo.

O limite vem da subscrição, pelo que uma contagem negociada produz efeito assim que é definida. O plano Gratuito tem 1 slot, o Professional, gratuito para quem cumpre os requisitos, tem 3, e um plano pago tem um slot por cada licença flutuante.

### Máquinas diferentes num mês

A partir de 17 de janeiro de 2027, quando entra em vigor a versão 2026-12-18 dos Termos de Serviço, cada licença abrange até 5 máquinas diferentes num mês civil (UTC), uma de cada vez. Num plano disponibilizado sem custos, o valor é de 3 por slot de máquina: 3 máquinas por mês no plano Gratuito, 9 no Professional sem custos e 3 enquanto o Professional sem custos funcionar com limites provisórios. Os valores são partilhados por toda a subscrição, e um Formulário de Encomenda pode definir outro valor.

- Só é recusado o licenciamento de uma máquina que ainda não foi contada nesse mês. As renovações, os backups e o trabalho numa máquina já contada nesse mês nunca o são.
- Um servidor que passa para hardware novo dentro da tolerância de 40 dias de [Mover uma VM](/pt/docs/subscription-licensing-operations#moving-a-vm) conta como a mesma máquina.

## A emissão bloqueia, a renovação não

- **Emitir uma licença nova pára no limite.** Com todos os slots ocupados, criar, copiar, mover ou restaurar um servidor numa máquina que não detém nenhum slot falha com `MAX_MACHINES_REACHED` e nada é aprovisionado. Volta a funcionar assim que um slot fica livre ou são acrescentadas licenças.
- **Num plano pago, renovar uma licença existente nunca pára.** Uma máquina que renova enquanto todos os slots estão ocupados continua a funcionar, quer a máquina renove por si quer o `rdc` renove por ela, e o seu slot é assinalado como acima do limite. A marca aparece no portal em Settings > Usage > Machine slots e no `rdc plan status`, e desaparece quando a máquina volta a estar dentro do limite. Os backups continuam.
- **Num plano disponibilizado sem custos, uma renovação acima do limite é recusada** com `RENEWAL_OVER_MACHINE_LIMIT`, exceto durante os 30 dias após o fim de um plano pago. A licença instalada mantém-se, e a máquina continua a funcionar com ela até esta expirar em definitivo.

Num plano pago, uma máquina que renova uma licença que já tem não é capacidade nova, e recusá-la pararia os backups numa infraestrutura que já estava paga.

## Emissões mensais de licenças de repositório

A página de utilização do portal e o `rdc plan status -m <machine>` mostram a contagem do mês civil atual (UTC). A contagem inclui as primeiras emissões e as atualizações que devolvem uma licença recém-assinada. As tentativas falhadas e as entradas de lote inalteradas não são contadas.

## Clusters

O clustering faz parte de um acordo Enterprise, através de um parceiro certificado no seu país ou diretamente com a Rediacc. Não é uma opção de autosserviço.

1. **Um nó é uma máquina.** Um cluster não tem identidade de licenciamento. Cada nó conta como uma máquina autónoma.
2. **Sem partilha.** Um nó reivindica o seu próprio slot na primeira vez que um repositório é colocado nele, com a mesma retenção de 5 horas.
3. **Construir é gratuito, colocar é medido.** Criar o cluster, juntar nós e levantar o plano de controlo não usam slots. A medição começa quando um repositório chega a um nó.
4. **Um fork de cluster mede de novo.** Cada repositório de um cluster com fork recebe a sua própria licença na primeira utilização. Migrar um repositório entre máquinas mantém a sua licença.
5. **A renovação continua flexível.** Um cluster que cresceu além da sua contagem continua a funcionar e reporta os seus nós acima do limite. Acrescentar um nó continua a parar no limite.

As contagens de ativação dos clusters são acordadas na encomenda. Consulte [Contacto](/pt/contact) para iniciar essa conversa.

## Relacionado

- [Subscrição e Licenciamento](/pt/docs/subscription-licensing)
- [Renovação de licenças nas máquinas](/pt/docs/subscription-licensing-renewal)
