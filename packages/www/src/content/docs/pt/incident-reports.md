---
title: "Relatórios de Incidentes: Por Fases, Assinados e Verificáveis"
description: "Gere o alerta precoce, a notificação e o relatório final de um incidente em JSON, STIX 2.1 ou PDF, assinados e verificáveis, com os campos mapeados para a NIS2 e o RGPD."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: pt
sourceHash: "e5e95424f08100dd"
sourceCommit: "b1b9f27040dca1831906a6c426c3c760a1f186f4"
---

# Relatórios de incidentes

Um incidente declarado ([Resposta a incidentes](/pt/docs/incident-response)) produz três relatórios por fases para apresentar a um regulador. Os relatórios estão planeados e ainda não estão disponíveis nas contas alojadas pela Rediacc. O Rediacc gera os documentos a partir das provas. Saber se um incidente é significativo ou notificável continua a ser uma avaliação do cliente, e cada relatório di-lo. O Rediacc não apresenta nada em nome do cliente.

## Fases

Cada fase herda as secções da anterior.

| Fase | Prazo | Acrescenta |
|---|---|---|
| Alerta precoce | 24 horas após o conhecimento | Cabeçalho, linha cronológica, indicadores de comprometimento, impacto transfronteiriço e suspeita de ato malicioso |
| Notificação | 72 horas após o conhecimento | Avaliação inicial, impacto nos dados e técnicas ATT&CK |
| Final | Um mês civil após a notificação | Causa raiz e passos de mitigação |

O relatório final segue-se a uma notificação, por isso gere primeiro a notificação. Cada facto indica como é conhecido: observado nas provas, introduzido pelo cliente ou inferido. Um facto inferido traz uma confiança e um motivo. A avaliação, as categorias de dados, os Estados-Membros, a causa suspeita, as ações tomadas, o ponto de contacto e as técnicas são introduzidos na página do incidente antes de gerar.

## Gerar um relatório

Onde os relatórios estiverem disponíveis, são gerados assim:

1. Abra a página do incidente e preencha os dados do cliente para a fase.
2. Transfira a fase no formato necessário, ou execute:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

O `--format` só se aplica com `--stage` e assume `json` por omissão. O ficheiro tem o nome do id do seu relatório.

| Formato | Utilização |
|---|---|
| JSON | A forma canónica e verificável |
| STIX 2.1 | Um pacote de indicadores para ferramentas de threat intelligence |
| PDF | Um documento legível com o aviso legal, um código QR e o hash do relatório em cada rodapé |

Os relatórios PDF estão disponíveis em todas as línguas do site.

## Verificar um relatório

Cada relatório é assinado, pelo que qualquer alteração posterior à assinatura é detetada. Existem três verificações:

- **Página de verificação.** O código QR do PDF abre `/account/verify/report/<id>`. A verificação corre no navegador e nada é enviado. Um ficheiro JSON é verificado por completo. Um PDF só pode ser associado ao hash do seu relatório, por isso verifique o JSON de que proveio.
- **CLI.** Para um relatório JSON:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  O comando termina com `1` quando o conteúdo ou a assinatura não coincidem.
- **Selo das provas.** Dentro de cada relatório, o resultado de **Verificar as evidências** para a janela.

## Mapa de campos

Os campos do relatório mapeiam-se para o art. 23.º, n.º 4, da NIS2 e o art. 33.º, n.º 3, do RGPD, pelo que o conteúdo passa de um para o outro sem ser redigitado. O modelo DORA de incidente grave (Regulamento de Execução (UE) 2025/302, anexo I) é um conjunto de relatórios próprio, com campos numerados próprios, e não é derivado das fases da NIS2. Por exemplo, o momento do conhecimento corresponde ao art. 23.º, n.º 4, alínea a), da NIS2 e ao art. 33.º, n.º 1, do RGPD, e a cronologia ao art. 23.º, n.º 4, alínea d), e ao art. 33.º, n.º 3, alínea a). Um campo sem equivalente num regime indica porquê.

## O que um relatório não afirma

- Os registos de fluxo comprovam o volume e o destino, não o conteúdo.
- Saber se o incidente é significativo ou notificável é uma avaliação do cliente.

## Relacionado

- [Resposta a incidentes](/pt/docs/incident-response)
- [Forense](/pt/docs/forensics)
- [Resposta a incidentes de segurança](/pt/docs/security-incident-response)
