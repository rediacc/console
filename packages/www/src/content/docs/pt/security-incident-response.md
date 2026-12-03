---
title: "Resposta a Incidentes de Segurança"
description: "Como o Rediacc trata os seus próprios incidentes de segurança: os avisos por fases aos clientes, os campos do art. 33.º, n.º 3, do RGPD, o caminho de notificação do CRA e o que os clientes recebem."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: pt
sourceHash: "5872c4e2491707fc"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

Esta página descreve o que acontece quando o próprio Rediacc tem um incidente de segurança, como um comprometimento dos seus sistemas ou uma vulnerabilidade ativamente explorada nos seus produtos. Os incidentes dentro dos repositórios do próprio cliente cabem ao cliente investigar e comunicar, e o Rediacc fornece as ferramentas de prova ([Resposta a incidentes](/pt/docs/incident-response)). Os relatos de vulnerabilidades vindos do exterior seguem a [política de divulgação](/pt/docs/security-disclosure-policy).

## Fases

Cada incidente tem um relógio que começa quando o Rediacc toma conhecimento dele. A informação é divulgada por fases, porque o quadro completo raramente se conhece no primeiro dia e o art. 33.º, n.º 4, do RGPD permite a informação faseada.

| Fase | Prazo | Conteúdo |
|---|---|---|
| Alerta precoce | Nas 24 horas seguintes | O que se sabe até agora, e se se suspeita de atos maliciosos |
| Notificação | Nas 72 horas seguintes | A natureza do incidente, uma avaliação inicial e as medidas tomadas |
| Relatório final | No prazo de um mês após a notificação; 14 dias depois de existir uma medida corretiva ou de mitigação, no caso de uma vulnerabilidade ativamente explorada | Uma descrição detalhada, a causa raiz e as medidas aplicadas e em curso |

## Campos do art. 33.º, n.º 3

Cada fase traz os quatro elementos do art. 33.º, n.º 3, do RGPD:

1. A natureza da violação, com as categorias e o número aproximado de titulares de dados e de registos.
2. O nome e os dados de contacto do ponto de contacto.
3. As consequências prováveis.
4. As medidas tomadas ou propostas, incluindo as medidas para atenuar os efeitos adversos.

Um valor ainda desconhecido é assinalado como tal, com a data até à qual será conhecido.

## O que os clientes recebem

Quando um incidente afeta uma organização:

- Cada fase chega como um aviso no portal e um e-mail para os proprietários, administradores e o contacto de segurança. As preferências de notificação não se aplicam, porque se trata de comunicações de segurança.
- Uma faixa no portal liga à página do incidente, que mostra todas as fases publicadas.
- Cada fase oferece um pacote STIX 2.1 com os indicadores de comprometimento para as ferramentas de segurança.

Uma organização que não é afetada não recebe nada. Os proprietários e administradores definem o contacto de segurança no portal.

## Notificação regulamentar

- **RGPD.** Quando o Rediacc é subcontratante, o aviso por fases informa o responsável pelo tratamento sem demora injustificada (art. 33.º, n.º 2), e o responsável decide sobre a notificação à sua autoridade. Quando o Rediacc é responsável pelo tratamento, notifica a autoridade de controlo competente no prazo de 72 horas, sempre que possível (art. 33.º, n.º 1).
- **Cyber Resilience Act.** A partir de 11 de setembro de 2026, o art. 14.º do Regulamento (UE) 2024/2847 exige que um fabricante comunique uma vulnerabilidade ativamente explorada ou um incidente grave à CSIRT designada e à ENISA através da plataforma única de notificação, nas mesmas etapas de 24 horas, 72 horas e final. Um único registo de incidente alimenta o aviso ao cliente e a notificação.

## Comunicar um incidente suspeito

Qualquer pessoa que suspeite de um incidente que afete o Rediacc, incluindo um cliente que veja um comportamento inesperado num componente do Rediacc, escreve para [security@rediacc.com](mailto:security@rediacc.com).

## Relacionado

- [Política de divulgação de vulnerabilidades](/pt/docs/security-disclosure-policy)
- [Resposta a incidentes](/pt/docs/incident-response)
- [Relatórios de incidentes](/pt/docs/incident-reports)
