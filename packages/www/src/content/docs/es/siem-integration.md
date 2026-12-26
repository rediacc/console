---
title: Integración con SIEM
description: Enruta los eventos de auditoría de Rediacc a Splunk, OpenSearch, Sentinel o cualquier SIEM compatible con OpenTelemetry, y lee los mismos eventos en el portal.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: es
sourceHash: "5dfa78d5ae8a4ca6"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Integración con SIEM

Cada evento a nivel de cuenta (inicio de sesión, almacenamiento de configuración, licencias) y cada operación de la CLI a nivel de máquina (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) se guarda en el registro de auditoría del servidor de cuentas y se emite además como un registro de log de OpenTelemetry. Un OpenTelemetry Collector apuntado al servidor de cuentas reenvía esos registros a Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch o cualquier otro SIEM.

El despliegue de referencia del collector está en el repositorio público, en [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Atributos de los registros

Los tipos de evento forman una lista cerrada, y añadir uno necesita un cambio de código controlado por CI, de modo que quienes redactan reglas pueden fiarse del vocabulario.

| Atributo | Significado |
|---|---|
| `event.domain` | Siempre `rediacc.audit`; filtra por él para ignorar otros logs |
| `event.name` | El tipo de evento, como `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` y así sucesivamente |
| `enduser.id` | El usuario que inició la acción |
| `organization.id`, `team.id` | Ámbito de organización y equipo |
| `audit.data.*` | Los detalles de la operación, aplanados |

## Configurar la canalización

1. Despliega el collector:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Escucha en `:4318` (OTLP sobre HTTP) y por defecto imprime los registros en su propia salida, lo que sirve para comprobar antes la canalización.

2. Apunta el servidor de cuentas a él con una variable de entorno y después reinicia el servidor. Un servidor on-premise la define en el entorno de su proceso.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. En `config.yaml`, quita el comentario de un exportador y úsalo en lugar de `debug` en la canalización `logs`, y después reinicia el collector. El archivo incluye ejemplos para OpenSearch, Splunk HEC, AWS CloudWatch Logs y Microsoft Sentinel (mediante el exportador de Azure Monitor). También sirve cualquier [exportador contrib](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) que acepte logs.

Las claves sensibles, como contraseñas, tokens y secretos, se ocultan en el collector antes de exportar.

## Reglas de detección

Los eventos encajan con las reglas [Sigma](https://sigmahq.io), que `sigma-cli` convierte en consultas nativas de cada SIEM. Esta regla detecta un fork de repositorio fallido:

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

## Fiabilidad

La emisión es de tipo lanzar y olvidar. Una caída del collector nunca bloquea ni hace fallar una petición de Rediacc, y todos los eventos se conservan igualmente en el registro de auditoría. El procesamiento por lotes y el reintento del collector cubren las caídas breves.

## Cumplimiento

La canalización de auditoría es una entrada para los controles de registro y supervisión del acceso, como el art. 30 del RGPD, SOC 2 CC6.1 y CC7.2, el Req. 10 de PCI DSS y el art. 21 de NIS2. Las líneas de tiempo de incidentes, los relojes y los informes por etapas son funciones aparte ([Respuesta a incidentes](/es/docs/incident-response)).

## Auditoría de la consola

**/account/console/audit** es la vista en el portal de las acciones realizadas mediante la consola web, para propietarios y administradores. Responde a quién ejecutó qué, y es la comprobación más rápida antes de conectar un SIEM.

1. Lee los registros: ejecuciones de comandos, guardados de configuración y política, verificaciones reforzadas y revelaciones, de más reciente a más antiguo, con hora, tipo, actor, destino y detalle. Los actores de agentes y de soporte aparecen marcados.
2. Filtra por tipo de evento o ID de usuario del actor, y selecciona **Cargar más** para ver registros más antiguos.
3. Comprueba la cadena de hashes. Cada día muestra íntegro, roto o aún no compactado, y se cuentan los registros ilegibles.

Una organización con un plan sin auditoría ve una vista previa de los recuentos diarios de registros y un enlace a la página de suscripción.

## Relacionado

- [Monitorización](/es/docs/monitoring)
- [Análisis forense](/es/docs/forensics)
- [Modelo de seguridad](/es/docs/security-model)
