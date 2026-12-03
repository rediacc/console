---
title: "Política de Divulgação de Vulnerabilidades"
description: "Como comunicar uma vulnerabilidade de segurança no Rediacc: âmbito, porto seguro, como comunicar e que tempos de resposta esperar."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: pt
sourceHash: "a05083f327bd078d"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

O Rediacc acolhe relatos de vulnerabilidades de segurança nos seus produtos e serviços. Esta política indica o que está no âmbito, como comunicar e o que um autor de relatório pode esperar. O ficheiro de contacto legível por máquina está em `/.well-known/security.txt` (RFC 9116).

## Âmbito

No âmbito:

- A CLI `rdc` e o orquestrador de máquinas `renet`.
- O servidor de contas, o seu portal web e a sua API.
- Os sites do Rediacc em `rediacc.com` e `rediacc.cloud`.
- Os artefactos de lançamento: binários, imagens de contentores e instaladores.

Fora do âmbito:

- Deteções que exigem acesso físico a uma máquina, ou um endpoint que o autor do relatório já controla.
- Negação de serviço por volume, spam e engenharia social sobre o pessoal.
- Relatórios de scanners automáticos sem impacto demonstrado.
- Vulnerabilidades em software de terceiros que o Rediacc redistribui sem alterações. Estas vão para o projeto de origem, sendo bem-vinda uma cópia aqui.

## Como comunicar

Envie o relatório para [security@rediacc.com](mailto:security@rediacc.com), em inglês sempre que possível, com:

1. O produto e a versão afetados, ou o URL.
2. Os passos para reproduzir, ou uma prova de conceito.
3. O impacto esperado.
4. Se o problema já é público ou está a ser explorado.
5. Um endereço de contacto e se se pretende crédito.

Os dados reais de clientes ficam fora do relatório: basta uma prova mínima de acesso.

## Porto seguro

O Rediacc não promoverá nem apoiará ações judiciais contra um autor de relatório que aja de boa-fé, o que significa que o autor:

- Testa apenas contas, máquinas e dados próprios, ou ativos que pertençam ao Rediacc.
- Pára na prova do problema, sem ler, alterar, copiar nem eliminar dados de terceiros.
- Não degrada o serviço para outros utilizadores.
- Comunica prontamente e mantém os detalhes privados até à data de divulgação.

O trabalho dentro destes limites é tratado como autorizado, e o Rediacc di-lo-á a um terceiro que o pergunte.

## Tempos de resposta

| Passo | Objetivo |
|---|---|
| Confirmação de receção | 2 dias úteis |
| Primeira avaliação, com gravidade | 5 dias úteis |
| Atualizações de estado enquanto aberto | Pelo menos de 14 em 14 dias |
| Correção ou mitigação, problema crítico | 14 dias a partir da avaliação |
| Correção ou mitigação, outros problemas confirmados | 90 dias a partir da avaliação |

Um relatório que precise de mais tempo recebe uma explicação e uma nova data.

## Divulgação coordenada

Os detalhes são publicados com a correção, normalmente nos 90 dias seguintes à primeira avaliação. Um autor que queira uma publicação mais cedo ou mais tarde indica uma data, e ambas as partes chegam a acordo sobre uma. Uma vulnerabilidade já explorada na natureza é tratada como um incidente ([Resposta a incidentes de segurança](/pt/docs/security-incident-response)).

## Crédito

Um relatório confirmado é creditado nas notas de lançamento ou no aviso sob o nome ou pseudónimo que o autor escolher. O Rediacc não gere um programa de recompensas pago.

## Relacionado

- [Resposta a incidentes de segurança](/pt/docs/security-incident-response)
- [Segurança da conta e API](/pt/docs/account-security)
