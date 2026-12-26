---
title: "Forense: Deteção"
description: "Como a forense assinala tráfego anómalo, passa um repositório para captura completa e alerta proprietários e administradores."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: pt
sourceHash: "1863590d94209bbb"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Forense: deteção

A captura, por si só, mostra o que aconteceu depois de alguém olhar. A deteção olha para os registos à medida que chegam, pelo que um repositório que começa a enviar dados para fora é assinalado enquanto isso acontece. Cada repositório é comparado com o seu próprio histórico, nunca com um limiar fixo para todos. Nas contas alojadas pela Rediacc, a deteção está planeada e ainda não está disponível.

## O gatilho de pico

Em todos os níveis de captura, um gatilho vigia os bytes de saída por minuto. Quando um minuto sobe acima de dez vezes a média móvel do próprio repositório, e acima de 50 MiB, o repositório passa para captura `full` durante 24 horas. O gatilho precisa primeiro de 24 horas de observação. Um minuto que dispara não alimenta a média, pelo que uma exfiltração não pode subir a base que deve apanhar a seguinte.

O gatilho corre na máquina, pelo que reage de imediato, mesmo offline.

## Detetores do lado do servidor

O servidor da conta executa os seus próprios detetores sobre os registos recebidos, pelo que a deteção sobrevive a uma máquina comprometida. Nenhum modelo de linguagem lê registos individuais.

| Detetor | Procura |
|---|---|
| Bases por hora da semana | Bytes, ligações, destinos, nomes DNS e processos fora do ritmo habitual do repositório para essa hora |
| Novidade de fluxo | Um fluxo diferente dos fluxos vistos antes |
| Valores atípicos de lote | Um lote de fluxos que pontua como atípico, com as características que determinaram a pontuação |
| Visto pela primeira vez | Um processo que abre um ficheiro sensível que nunca tinha aberto |

Cada deteção lista os motivos que a produziram, e a sua explicação é construída a partir desses motivos.

## Alertas

Uma deteção torna-se uma notificação no portal e um e-mail para proprietários, administradores e o contacto de segurança. Uma deteção numa máquina offline passa o repositório dessa máquina para `full` e é entregue quando a ligação regressa, com a sua hora de deteção original.

## Atualizações dos detetores

Os parâmetros dos detetores são distribuídos em pacotes assinados, e um pacote não assinado ou mais antigo é recusado. As instalações isoladas da rede recebem o mesmo pacote assinado com `rdc server bundle`, a menos que se passe `--no-models`.

## Passos seguintes

1. Abra uma investigação sobre o repositório para ver os fluxos assinalados na linha cronológica.
2. Declare um incidente para congelar as provas ([Resposta a incidentes](/pt/docs/incident-response)).

## Relacionado

- [Forense](/pt/docs/forensics)
- [Resposta a incidentes](/pt/docs/incident-response)
