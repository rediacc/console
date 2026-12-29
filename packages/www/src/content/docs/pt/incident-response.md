---
title: "Resposta a Incidentes: Investigar, Declarar e Preservar Provas"
description: "Abra uma investigação sobre um repositório ou máquina, verifique as provas, declare um incidente para as congelar e iniciar os relógios de 24 horas e 72 horas, e exporte-o com o rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: pt
sourceHash: "6d60d39c552007d6"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

# Resposta a incidentes

Este fluxo cobre um incidente dentro dos repositórios do próprio cliente. Lê os registos descritos em [Forense](/pt/docs/forensics). Nas contas alojadas pela Rediacc, estes registos estão planeados e ainda não estão disponíveis. Os incidentes nos sistemas do próprio Rediacc seguem a [Resposta a incidentes de segurança](/pt/docs/security-incident-response).

## Acesso

A investigação exige um plano pago e a função de proprietário ou administrador. Abrir uma investigação pede uma nova autenticação recente. A investigação fica depois aberta durante 60 minutos. Cada visualização é auditada. O suporte do Rediacc só vê os dados sob uma concessão que o cliente emita, que dura no máximo 7 dias e pode ser revogada a qualquer momento.

As leituras pela CLI precisam do âmbito `forensics:read`, e declarar e fechar precisam de `incident:manage`. Os proprietários e administradores recebem ambos depois de uma aprovação elevada no navegador, no portal.

## Ler a linha cronológica

**Investigar** no portal pede primeiro uma aplicação ou um servidor e um período. A lista assinala cada um que não enviou registos. A página de uma aplicação e a página de um servidor têm um botão **Investigar** que leva diretamente à respetiva linha do tempo.

A página Investigate junta um repositório ou máquina numa linha cronológica de eventos de auditoria, execuções, fluxos de rede, aberturas de ficheiros e anomalias, para uma janela até 31 dias. Um período sem provas aparece como uma linha de lacuna com o nome da máquina e o motivo. Os mesmos dados estão disponíveis a partir da CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

O `--since` e o `--until` aceitam um instante ISO 8601 ou um intervalo para trás a partir de agora, como `90m`, `24h` ou `7d`. A janela predefinida são as últimas 24 horas.

## Verificar as provas

**Verificar as evidências** volta a calcular no navegador as cadeias de hashes da janela e lista todas as lacunas e edições. As provas acima de 2 GiB são demasiado grandes para o navegador, por isso verifique-as a partir de um diretório:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

O comando termina com `1` quando encontra uma lacuna ou uma edição. O `--machine-key` fornece uma chave de máquina de 64 carateres vinda de fora do diretório e pode ser repetido.

## Declarar um incidente

Declarar congela as provas: o incidente é registado com a sua janela, o declarante e o momento do conhecimento, a janela fica protegida contra remoção, o repositório sofre um fork como snapshot com a etiqueta `incident-<id>` e a captura passa para `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Três relógios começam no momento do conhecimento, que pode ser definido antes da declaração e nunca depois:

| Relógio | Prazo |
|---|---|
| Alerta precoce | 24 horas após o conhecimento |
| Notificação | 72 horas após o conhecimento |
| Relatório final | Um mês civil após a notificação |

O `rdc incident status [id]` mostra cada relógio como pendente, a vencer em 6 horas, em atraso ou concluído.

Um passo de máquina falhado mantém o registo, termina com `1` e indica o comando que repete apenas os passos falhados:

```bash
rdc incident declare mail --resume <id>
```

O `--resume` mantém a janela e o conhecimento originais, pelo que exclui `--since`, `--until` e `--aware-at`.

## Exportar as provas

```bash
rdc incident export <id> --out ./incident-evidence
```

A exportação contém o registo do incidente, a linha cronológica e os ficheiros de provas em bruto. As cadeias são verificadas pelo caminho, com o resultado em `verification.json`. O comando termina com `1` quando as provas mostram uma lacuna ou uma edição. Com `--stage`, escreve em vez disso um relatório assinado ([Relatórios de incidentes](/pt/docs/incident-reports)).

## Fechar um incidente

```bash
rdc incident close <id>
```

A retenção das provas termina 30 dias depois do fecho.

## Relacionado

- [Forense](/pt/docs/forensics)
- [Relatórios de incidentes](/pt/docs/incident-reports)
- [Resposta a incidentes de segurança](/pt/docs/security-incident-response)
