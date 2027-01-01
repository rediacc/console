---
title: "Forense: Provas a Partir do Interior de um Repositório Comprometido"
description: "Registe fluxos de rede e aberturas de ficheiros sensíveis por repositório num nível de captura à escolha, guardados como provas assinadas e encadeadas que sobrevivem a um comprometimento."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: pt
sourceHash: "a4fb641949a85020"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Forense

A forense responde a duas perguntas depois de o software dentro de um repositório ser comprometido: quando foram retirados dados e quais. O Rediacc não consegue fechar uma falha em software de terceiros, por isso regista provas que sobrevivem ao comprometimento. Um coletor na máquina escreve os registos fora do repositório, e estes são enviados para um armazenamento que os administradores do cliente não podem modificar. Nas contas alojadas pela Rediacc, este armazenamento está planeado e ainda não está disponível, pelo que ali não são guardados registos.

Os registos comprovam o volume, o destino e a hora, não o conteúdo. O [fluxo de incidentes](/pt/docs/incident-response) lê-os, e os [relatórios de incidentes](/pt/docs/incident-reports) transformam-nos em documentos assinados para um regulador.

## O que é registado

A captura é por repositório.

| Registo | Conteúdo |
|---|---|
| Fluxo de rede | Hora, processo, endereço e porta de destino, protocolo, bytes de saída e de entrada, nome DNS, ASN e país quando conhecidos |
| Abertura de ficheiro | Hora, processo e caminho, para um caminho da lista de sensíveis |
| Heartbeat | Uma marca assinada em cada lote, para que um coletor parado apareça como uma lacuna e não como silêncio |

A lista de sensíveis predefinida abrange ficheiros `.env`, chaves, certificados, bases de dados de palavras-passe e despejos de bases de dados. Um repositório pode alargar ou substituir a lista. Os conteúdos transmitidos e os conteúdos dos ficheiros nunca são registados.

## Definir o nível de captura

Cada repositório tem um nível. Um nível mais alto regista tudo o que um mais baixo regista.

| Nível | Registado |
|---|---|
| `basic` | Um resumo a cada 5 minutos por destino, porta e protocolo |
| `standard` | Um registo de fluxo por minuto, com processo e nome DNS |
| `full` | Standard, mais aberturas de ficheiros em caminhos sensíveis |

```bash
rdc forensics level mail standard
```

O nível é limitado ao que o plano inclui, e um plano sem quota de forense não regista nada. A forense é só para planos pagos, e um upgrade começa sem histórico. A quota de forense de um plano é um quarto da sua quota de armazenamento de backups ([Preços](/pt/pricing)).

Um repositório cujo tráfego de saída salta muito acima da sua própria norma passa automaticamente para `full` durante 24 horas ([Forense: deteção](/pt/docs/forensics-detection)).

## Quota e retenção

Quando a quota está cheia, os registos mais antigos são removidos primeiro. Os 7 dias mais recentes ficam bloqueados e nunca são removidos. Se só os registos bloqueados excederem a quota, os novos lotes são recusados, e o nível desce para `basic` quando a ingestão projetada não coubesse. Os proprietários e administradores são notificados aos 80 por cento da quota, na descida para `basic` e numa recusa.

Os registos dentro de um incidente declarado são mantidos até 30 dias depois de o incidente fechar ([Resposta a incidentes](/pt/docs/incident-response)).

## Integridade

Os registos são enviados em lotes a cada 30 segundos. Cada lote é assinado pela máquina e encadeado ao anterior, pelo que um lote removido ou editado quebra a cadeia. A máquina pode acrescentar registos, mas não os pode substituir nem eliminar. Os lotes aguardam localmente durante uma perda de ligação. Os ficheiros diários de auditoria encadeiam-se da mesma forma.

O `rdc forensics verify` e o botão **Verificar as evidências** na página da investigação voltam a calcular as cadeias e listam todas as lacunas ou edições.

## O que o Rediacc pode ler

O servidor da conta lê destinos, portas, nomes de processos, nomes DNS, contagens de bytes e caminhos de ficheiros sensíveis, porque a linha cronológica e a deteção precisam deles. Os endereços de clientes de entrada são guardados truncados e eliminados por completo ao fim de 30 dias, e a cadeia continua a verificar. Os destinos de saída ficam inteiros, porque são a prova.

Os clientes leem os registos através de uma investigação, que exige um plano pago, a função de proprietário ou administrador e uma nova autenticação recente. Cada visualização é auditada. O suporte do Rediacc só vê dados de forense sob uma concessão limitada no tempo que o cliente emita. Os termos de tratamento estão no [acordo de tratamento de dados](/pt/data-processing-agreement).

## Relacionado

- [Forense: deteção](/pt/docs/forensics-detection)
- [Resposta a incidentes](/pt/docs/incident-response)
- [Relatórios de incidentes](/pt/docs/incident-reports)
