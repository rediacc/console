---
title: Integração SIEM
description: Encaminhe os eventos de auditoria do Rediacc para o Splunk, o OpenSearch, o Sentinel ou qualquer SIEM compatível com OpenTelemetry, e leia os mesmos eventos no portal.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: pt
sourceHash: "5dfa78d5ae8a4ca6"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Integração SIEM

Cada evento ao nível da conta (início de sessão, armazenamento de configuração, licenças) e cada operação de máquina da CLI (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) fica guardado no registo de auditoria do servidor de conta e é também emitido como um registo de log OpenTelemetry. Um OpenTelemetry Collector apontado ao servidor de conta reencaminha esses registos para o Splunk, o OpenSearch, o Microsoft Sentinel, o AWS CloudWatch ou qualquer outro SIEM.

A implementação de referência do collector está no repositório público em [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Atributos dos registos

Os tipos de evento formam uma lista fechada, e acrescentar um exige uma alteração de código controlada pelo CI, pelo que os autores de regras podem confiar no vocabulário.

| Atributo | Significado |
|---|---|
| `event.domain` | Sempre `rediacc.audit`; filtre por ele para ignorar outros logs |
| `event.name` | O tipo de evento, como `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` e assim por diante |
| `enduser.id` | O utilizador que iniciou |
| `organization.id`, `team.id` | Âmbito da organização e da equipa |
| `audit.data.*` | Os detalhes da operação aplanados |

## Configurar o pipeline

1. Implemente o collector:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Escuta em `:4318` (OTLP sobre HTTP) e, por omissão, imprime os registos na sua própria saída, o que é útil para verificar primeiro o pipeline.

2. Aponte o servidor de conta para ele com uma variável de ambiente e reinicie depois o servidor. Um servidor on-premise define-a no ambiente do seu processo.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. No `config.yaml`, descomente um exportador e use-o no lugar de `debug` no pipeline `logs`, reiniciando depois o collector. O ficheiro traz exemplos para o OpenSearch, o Splunk HEC, o AWS CloudWatch Logs e o Microsoft Sentinel (através do exportador Azure Monitor). Qualquer [exportador contrib](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) que aceite logs também funciona.

As chaves sensíveis, como palavras-passe, tokens e segredos, são ocultadas no collector antes da exportação.

## Regras de deteção

Os eventos adequam-se às regras [Sigma](https://sigmahq.io), que o `sigma-cli` converte em consultas nativas para cada SIEM. Esta regra corresponde a um fork de repositório falhado:

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## Fiabilidade

A emissão é do tipo dispara e esquece. Uma falha do collector nunca bloqueia nem faz falhar um pedido do Rediacc, e todos os eventos continuam guardados no registo de auditoria. O batching e as novas tentativas no collector cobrem as falhas curtas.

## Conformidade

O pipeline de auditoria é uma entrada para os controlos de registo e monitorização de acessos, como o art. 30.º do RGPD, o SOC 2 CC6.1 e CC7.2, o Req. 10 do PCI DSS e o art. 21.º da NIS2. As linhas cronológicas de incidentes, os relógios e os relatórios por fases são funcionalidades separadas ([Resposta a incidentes](/pt/docs/incident-response)).

## Auditoria da consola

O **/account/console/audit** é a vista no portal das ações realizadas através da consola web, para proprietários e administradores. Responde a quem executou o quê, e é a verificação mais rápida antes de ligar um SIEM.

1. Leia os registos: execuções de comandos, gravações de configuração e política, step-ups e revelações, dos mais recentes para os mais antigos, com hora, tipo, autor, alvo e detalhe. Os autores agente e suporte estão assinalados.
2. Filtre por tipo de evento ou ID de utilizador autor e selecione **Carregar mais** para ver registos mais antigos.
3. Verifique a cadeia de hashes. Cada dia mostra intacto, quebrado ou ainda não compactado, e os registos ilegíveis são contados.

Uma organização num plano sem auditoria vê uma pré-visualização das contagens diárias de registos e uma ligação para a página de subscrição.

## Relacionado

- [Monitorização](/pt/docs/monitoring)
- [Forense](/pt/docs/forensics)
- [Modelo de segurança](/pt/docs/security-model)
