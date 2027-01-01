---
title: "Máquinas e Clusters"
description: "Quantas máquinas uma licença cobre, porque é que uma máquina nova é gratuita nos primeiros 7 dias, o que acontece acima do limite e como são contados os clusters."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: pt
sourceHash: "fe45ab4fe73577b3"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Máquinas e clusters

Uma licença cobre até 5 máquinas que executam as aplicações do cliente, todas ao mesmo tempo. Uma máquina nova é gratuita nos primeiros 7 dias, por isso um teste curto, uma mudança ou uma substituição noutra máquina não precisa de uma licença adicional. O número de licenças por plano está na [página de preços](/pt/pricing).

## Como é contada uma máquina

- Uma máquina conta a partir do oitavo dia após a sua primeira licença de aplicação, enquanto uma aplicação nela tiver uma licença cuja data de renovação não tenha passado.
- Pode haver ao mesmo tempo tantas máquinas novas quantas o plano cobre, e nunca mais de 100, salvo indicação em contrário na encomenda. O trabalho novo em mais uma é recusado e nada é criado. Restaurar os dados do próprio cliente funciona lá na mesma; com um `rdc` antigo, é preciso atualizá-lo primeiro.
- Uma máquina é reconhecida pela identidade do hardware e do sistema. Uma máquina movida para novo hardware continua a ser a mesma se a sua licença for atualizada no prazo de 40 dias a contar da emissão, ou de 72 horas num plano gratuito pelo qual nunca se pagou. Um sistema reinstalado é uma máquina nova.
- Uma máquina que só guarda uma cópia enviada e nunca iniciada não conta.

| Plano | Máquinas cobertas | Máquinas novas de cada vez |
|---|---|---|
| Conta gratuita | 2 | 2 |
| Professional, gratuito para quem cumpre os requisitos | 3 (1 até a aprovação estar concluída) | 3 (1) |
| Professional | 5 por licença | o mesmo número |
| Business | 5 por licença | o mesmo número, no máximo 100 |
| Enterprise | 5 por licença, ou o número da encomenda | 100, ou o número da encomenda |

## Remover uma máquina

Ao remover uma máquina que já não é usada, o seu lugar fica logo livre. Tudo o que está nela continua a funcionar: aplicações, renovações de licenças, backups e o restauro dos dados do próprio cliente. Só o trabalho novo espera lá durante 7 dias. Se a máquina ainda estiver em uso ao fim de 7 dias, volta por si e conta de novo. Uma máquina desligada continua removida. Um proprietário ou administrador pode remover qualquer máquina e anular essa remoção no prazo de 24 horas. Nos primeiros 7 dias, quem acrescentou uma máquina também a pode remover, e anular a remoção da mesma forma.

## Acima do limite

Com mais máquinas do que o plano cobre, nada do que está a correr para e não há custos adicionais.

| Quando | O que espera | O que continua |
|---|---|---|
| Desde o dia em que uma máquina conta e o plano está cheio | Trabalho novo nas máquinas a mais: criar, copiar, trazer uma aplicação, restaurar como teste | Aplicações em execução, reinícios, renovações, backups |
| Ao fim de 30 dias | O mesmo trabalho em todas as máquinas | O mesmo, e mover uma aplicação para uma máquina coberta |
| Restaurar os dados do próprio cliente | Nunca espera. Com um `rdc` antigo, é preciso atualizá-lo primeiro | Funciona em todas as máquinas, também numa que foi removida |
| De novo dentro do plano, depois de remover uma máquina ou acrescentar uma licença | Nada | Tudo, de imediato |

As máquinas a mais são as últimas acrescentadas, a não ser que um proprietário ou administrador escolha outras. O proprietário recebe um e-mail no dia 5 de uma máquina nova que ficará a mais, no dia em que o plano é ultrapassado, e 7 e 23 dias depois. Os três últimos indicam as máquinas a mais e o dia a partir do qual o trabalho novo espera em todas as máquinas. Esse período começa com o e-mail sobre a ultrapassagem do plano. Se a contagem parecer errada, pode responder-se ao e-mail ou escrever para o [suporte](/pt/contact): uma pessoa verifica-a. Até à resposta, nenhum trabalho espera por causa da contagem, e os 30 dias ficam suspensos.

## Emissões mensais de licenças de repositório

A página de utilização do portal e o `rdc plan status -m <machine>` mostram a contagem do mês civil atual (UTC). Uma aplicação conta uma vez por máquina e mês. Outra licença para ela nessa máquina, por exemplo com `rdc plan refresh`, não conta. As renovações feitas pela própria máquina e as tentativas falhadas também não contam.

## Clusters

O clustering faz parte de um acordo Enterprise, através de um parceiro local certificado ou diretamente com a Rediacc. Não é uma opção de autosserviço.

1. **Um nó é uma máquina.** O cluster em si não é contado, mas cada nó que executa aplicações é.
2. **Construir é gratuito.** Criar o cluster, juntar nós e levantar o plano de controlo não precisam de licença. Um nó conta assim que lá se coloca uma aplicação, e os seus primeiros 7 dias são gratuitos como os de qualquer máquina.
3. **Um fork de cluster em nós existentes** não acrescenta nenhuma máquina. Cada repositório do cluster com fork recebe a sua própria licença na primeira utilização.
4. **Reduzir um cluster** ou destruí-lo liberta os lugares dos seus nós.
5. **O crescimento não para nada.** Um cluster com mais nós do que o plano cobre continua a funcionar. O trabalho novo espera como descrito em [Acima do limite](#over-the-limit).

O número de máquinas para clusters é acordado na encomenda. Consulte [Contacto](/pt/contact) para iniciar essa conversa.

## Relacionado

- [Subscrição e Licenciamento](/pt/docs/subscription-licensing)
- [Renovação de licenças nas máquinas](/pt/docs/subscription-licensing-renewal)
