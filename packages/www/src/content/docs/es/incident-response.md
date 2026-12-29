---
title: "Respuesta a incidentes: investigar, declarar y preservar las pruebas"
description: "Abre una investigación sobre un repositorio o una máquina, verifica las pruebas, declara un incidente para congelarlas e iniciar los relojes de 24 horas y 72 horas, y expórtalo con rdc."
category: Guides
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: es
sourceHash: "6d60d39c552007d6"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

# Respuesta a incidentes

Este flujo cubre un incidente dentro de los repositorios del propio cliente. Lee los registros descritos en [Análisis forense](/es/docs/forensics). En las cuentas que aloja Rediacc, estos registros están previstos y todavía no están disponibles. Los incidentes en los sistemas de Rediacc siguen [Respuesta a incidentes de seguridad](/es/docs/security-incident-response).

## Acceso

La investigación requiere un plan de pago y un rol de propietario o administrador. Abrir una investigación pide una reautenticación reciente. Después, la investigación permanece abierta 60 minutos. Cada consulta se audita. El soporte de Rediacc solo ve los datos mediante una concesión que emite el cliente, que dura como máximo 7 días y se puede revocar en cualquier momento.

Las lecturas de la CLI necesitan el ámbito `forensics:read`, y declarar y cerrar necesitan `incident:manage`. Los propietarios y administradores reciben ambos tras una aprobación elevada en el navegador del portal.

## Leer la línea de tiempo

**Investigar**, en el portal, pide primero una app o un servidor y un periodo. La lista marca los que no han enviado registros. La página de una app y la página de un servidor tienen un botón **Investigar** que lleva directamente a su cronología.

La página Investigate combina un repositorio o una máquina en una línea de tiempo de eventos de auditoría, ejecuciones, flujos de red, aperturas de archivos y anomalías, para una ventana de hasta 31 días. Un tramo sin pruebas aparece como una fila de hueco que nombra la máquina y el motivo. Los mismos datos están disponibles desde la CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` y `--until` aceptan un instante ISO 8601 o un intervalo hacia atrás desde ahora, como `90m`, `24h` o `7d`. La ventana predeterminada son las últimas 24 horas.

## Verificar las pruebas

**Verificar las pruebas** recalcula en el navegador las cadenas de hashes de la ventana y lista todos los huecos y ediciones. Las pruebas de más de 2 GiB son demasiado grandes para el navegador, así que verifícalas desde un directorio:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

El comando termina con `1` cuando encuentra un hueco o una edición. `--machine-key` aporta una clave de máquina de 64 caracteres desde fuera del directorio y se puede repetir.

## Declarar un incidente

Declarar congela las pruebas: el incidente se registra con su ventana, quien lo declara y el momento de tener conocimiento, la ventana queda protegida frente a su eliminación, el repositorio se bifurca como una instantánea etiquetada `incident-<id>` y la captura pasa a `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Tres relojes empiezan en el momento de tener conocimiento, que puede fijarse antes que la declaración y nunca después:

| Reloj | Plazo |
|---|---|
| Aviso temprano | 24 horas tras tener conocimiento |
| Notificación | 72 horas tras tener conocimiento |
| Informe final | Un mes natural después de la notificación |

`rdc incident status [id]` muestra cada reloj como pendiente, a vencer en menos de 6 horas, vencido o hecho.

Un paso fallido en una máquina conserva el registro, termina con `1` y nombra el comando que repite solo los pasos fallidos:

```bash
rdc incident declare mail --resume <id>
```

`--resume` conserva la ventana original y el momento de tener conocimiento, así que excluye `--since`, `--until` y `--aware-at`.

## Exportar las pruebas

```bash
rdc incident export <id> --out ./incident-evidence
```

La exportación contiene el registro del incidente, la línea de tiempo y los archivos de pruebas sin procesar. Las cadenas se verifican por el camino, con el resultado en `verification.json`. El comando termina con `1` cuando las pruebas muestran un hueco o una edición. Con `--stage`, escribe en su lugar un informe firmado ([Informes de incidentes](/es/docs/incident-reports)).

## Cerrar un incidente

```bash
rdc incident close <id>
```

La retención de las pruebas termina 30 días después del cierre.

## Relacionado

- [Análisis forense](/es/docs/forensics)
- [Informes de incidentes](/es/docs/incident-reports)
- [Respuesta a incidentes de seguridad](/es/docs/security-incident-response)
