---
title: "Máquinas e Clusters"
description: "Quantas máquinas uma licença cobre, porque é que uma máquina nova é gratuita nos primeiros 7 dias, o que acontece acima do limite e como são contados os clusters."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: pt
sourceHash: "7ab98f3ff45440c6"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Máquinas e Clusters

Uma licença cobre até 5 máquinas que executam as suas aplicações, todas ao mesmo tempo. Uma máquina que acrescenta é gratuita nos primeiros 7 dias.

## Como é contada uma máquina

- Uma máquina conta a partir do oitavo dia após a sua primeira licença de aplicação, enquanto tiver uma válida.
- Pode ter ao mesmo tempo tantas máquinas novas quantas o seu plano cobre, e nunca mais de 100, salvo indicação em contrário na sua encomenda. O trabalho novo em mais uma é recusado e nada é criado. Restaurar os seus próprios dados funciona lá na mesma; se o seu `rdc` for antigo, atualize-o primeiro.
- Uma máquina é reconhecida pela identidade do hardware e do sistema. Uma máquina movida para novo hardware continua a ser a mesma durante 40 dias, ou 72 horas num plano gratuito que nunca pagou. Um sistema reinstalado é uma máquina nova.
- Uma máquina que só guarda uma cópia enviada e nunca iniciada não conta.

| Plano | Máquinas cobertas | Máquinas novas de cada vez |
|---|---|---|
| Conta gratuita | 2 | 2 |
| Professional, gratuito se cumprir os requisitos | 3 (1 até a aprovação estar concluída) | 3 (1) |
| Professional | 5 por licença | o mesmo número |
| Business | 5 por licença | o mesmo número, no máximo 100 |
| Enterprise | 5 por licença, ou o número da encomenda | 100, ou o número da encomenda |

## Remover uma máquina

Remova uma máquina que já não usa e o lugar fica logo livre. O que nela corre continua a correr. Se ainda estiver em uso ao fim de 7 dias, volta por si na próxima renovação ou backup e conta de novo. Um proprietário ou administrador pode remover uma máquina e anular essa remoção no prazo de 24 horas. Nos primeiros 7 dias, quem a acrescentou também a pode remover.

## Acima do limite

| Quando | O que espera | O que continua |
|---|---|---|
| Desde o dia em que uma máquina conta e o plano está cheio | Trabalho novo nas máquinas a mais: criar, copiar, trazer uma aplicação, restaurar como teste | Aplicações em execução, reinícios, renovações, backups |
| Ao fim de 30 dias | O mesmo trabalho em todas as máquinas | O mesmo, e mover uma aplicação para uma máquina coberta |
| Restaurar os seus próprios dados | Nunca espera. Se o seu `rdc` for antigo, atualize-o primeiro | Funciona em qualquer máquina |
| De novo dentro do plano | Nada | Tudo, de imediato |

As máquinas a mais são as últimas acrescentadas, a não ser que um proprietário ou administrador escolha outras. O proprietário recebe um e-mail no dia 5 de uma máquina nova que ficará a mais, no dia em que o plano é ultrapassado, e 7 e 23 dias depois. Se a contagem parecer errada, responda ao e-mail: uma pessoa verifica-a e os 30 dias ficam suspensos.

## Emissões mensais de licenças de repositório

A página de utilização do portal e o `rdc plan status -m <machine>` mostram a contagem do mês civil atual (UTC). Uma aplicação conta uma vez por máquina e mês. Outra licença para ela nessa máquina, por exemplo com `rdc plan refresh`, não conta. As renovações feitas pela própria máquina e as tentativas falhadas também não contam.

## Clusters

O clustering faz parte de um acordo Enterprise, através de um parceiro local certificado ou diretamente com a Rediacc. Não é uma opção de autosserviço.

1. **Um nó é uma máquina.** O cluster em si não é contado.
2. **Construir é gratuito.** Um nó conta assim que lá se coloca uma aplicação, e os seus primeiros 7 dias são gratuitos como os de qualquer máquina.
3. **Um fork de cluster em nós existentes** não acrescenta nenhuma máquina.
4. **Reduzir um cluster** ou destruí-lo liberta os lugares dos seus nós.

As contagens de ativação dos clusters são acordadas na encomenda. Consulte [Contacto](/pt/contact) para iniciar essa conversa.

## Relacionado

- [Subscrição e Licenciamento](/pt/docs/subscription-licensing)
- [Renovação de licenças nas máquinas](/pt/docs/subscription-licensing-renewal)
