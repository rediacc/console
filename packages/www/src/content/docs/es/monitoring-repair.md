---
title: "Monitorización: reparación"
description: "Aplica las correcciones seguras de los hallazgos de salud de máquinas y repositorios, define una ventana de mantenimiento y corrige las colisiones de desafíos ACME."
category: Guides
tags:
  - operations
subcategory: operations
order: 9.1
language: es
sourceHash: "c839e2225723c3cc"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Monitorización: reparación

`rdc machine health` solo informa. `rdc machine repair` actúa sobre los hallazgos que tienen una corrección segura y después vuelve a comprobar la máquina. Cada corrección confirma primero que su hallazgo sigue existiendo, así que una segunda ejecución informa de que no hay nada que hacer.

## Ejecutar una reparación

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Ejecuta con `--dry-run` para listar lo que se ejecutaría.
2. Ejecuta sin él para aplicar las correcciones permitidas por defecto.
3. Lee la nueva comprobación del final. El código de salida es `0` cuando no queda nada, `1` cuando quedan advertencias o elementos solo para el operador, y `2` cuando queda un hallazgo de error o crítico o falló una corrección. Repair nunca termina con `3`.

Cada acción se escribe en el diario de la máquina con la etiqueta `rediacc-repair` y se lista en el array `actions` de `--output json`.

## Clases de corrección

| Clase | Comportamiento |
|---|---|
| `auto-safe` | Se ejecuta por defecto |
| `auto-with-backup` | Se ejecuta solo con `--with-backup`, tras una instantánea correcta; una instantánea fallida cancela la corrección |
| `operator-only` | Nunca se ejecuta. El comando imprime lo que hay que ejecutar a mano |

Todo lo que elimina datos con nombre o gasta dinero es `operator-only`.

| Hallazgo | Corrección |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, y después poda de contenedores detenidos, volúmenes huérfanos e imágenes sin usar |
| `container.unhealthy`, `container.restart-loop` | Reinicia el contenedor |
| Un servicio de Rediacc sigue ejecutando una versión sustituida (el código termina en `.binary.replaced`) | Reinicia los servicios del repositorio afectado (solo en la ventana de mantenimiento) |
| `cert.expiry.near` | Reinicia el proxy para que reintente la renovación |
| `acme.challenge.cname-shared` | Añade un registro ancla ACME (más abajo) |
| `repo.health.warning`, `repo.health.error` | Ejecuta el `repair()` del repositorio |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Se imprime como un comando que hay que ejecutar |

Los hallazgos sin corrección, como los fallos SMART, la temperatura, la memoria y una verificación de copia de seguridad fallida, solo se notifican. La poda nunca toca los directorios personales de los usuarios del hub.

## Ventana de mantenimiento

Algunas correcciones se ejecutan solo dentro de la ventana de mantenimiento de la máquina, escrita como `HH:MM-HH:MM` en UTC (puede cruzar la medianoche). Una máquina sin ventana nunca las ejecuta por sí sola.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` ejecuta a mano las correcciones exclusivas de la ventana.

## Reparación de repositorios

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

El comando ejecuta las funciones `repair()` que declara un Rediaccfile ([Servicios](/es/docs/services)), con las mismas clases. Un `repair()` sin declaración es `operator-only` y se ejecuta solo tras una confirmación o con `--yes`. Después se vuelve a comprobar la salud, y el código de salida sigue el nivel final: `0` correcto o sin comprobación, `1` advertencia, `2` error o una reparación fallida.

## Colisiones de desafíos ACME

Un registro DNS comodín que sea un CNAME hace que todos los nombres `_acme-challenge.<host>` lo sigan, de modo que las renovaciones de certificados colisionan. La corrección añade un registro TXT con el valor `rediacc-acme-anchor` en cada nombre que colisiona, usando el token de Cloudflare del proxy, y después reinicia el proxy. Los registros existentes nunca se modifican. También se ejecuta durante `rdc machine infra push`.

Para una delegación deliberada, como `_acme-challenge.mail.example.com` apuntando a otra zona, lista el nombre del certificado en `ACME_DELEGATED_NAMES` en el `config.env` del proxy. Los nombres listados nunca se anclan ni se notifican. Sin un token de Cloudflare utilizable, una delegación deja el hallazgo como `operator-only`. Cuando la comprobación no puede resolver un nombre, notifica `acme.challenge.unknown` como advertencia.

## Relacionado

- [Monitorización](/es/docs/monitoring)
- [Servicios](/es/docs/services)
- [Repositorios](/es/docs/repositories)
