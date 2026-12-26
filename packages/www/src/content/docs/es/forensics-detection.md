---
title: "Análisis forense: detección"
description: "Cómo el análisis forense marca el tráfico anómalo, cambia un repositorio a captura completa y avisa a propietarios y administradores."
category: Guides
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: es
sourceHash: "1863590d94209bbb"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Análisis forense: detección

La captura por sí sola muestra lo ocurrido cuando alguien lo consulta. La detección examina los registros a medida que llegan, de modo que un repositorio que empieza a sacar datos se señala mientras ocurre. Cada repositorio se compara con su propio historial, nunca con un umbral fijo para todos. En las cuentas que aloja Rediacc, la detección está prevista y todavía no está disponible.

## El disparador por picos

En todos los niveles de captura, un disparador vigila los bytes salientes por minuto. Cuando un minuto supera diez veces la media móvil del propio repositorio y supera los 50 MiB, el repositorio pasa a captura `full` durante 24 horas. El disparador necesita antes 24 horas de observación. Un minuto que dispara no alimenta la media, de modo que una exfiltración no puede elevar la línea base que debería detectar la siguiente.

El disparador se ejecuta en la máquina, así que reacciona al instante, incluso sin conexión.

## Detectores en el servidor

El servidor de cuentas ejecuta sus propios detectores sobre los registros entrantes, de modo que la detección sobrevive a una máquina comprometida. Ningún modelo de lenguaje lee registros individuales.

| Detector | Busca |
|---|---|
| Líneas base por hora de la semana | Bytes, conexiones, destinos, nombres DNS y procesos fuera del ritmo habitual del repositorio para esa hora |
| Novedad de flujo | Un flujo distinto de los vistos antes |
| Valores atípicos por lote | Un lote de flujos que puntúa como atípico, con las características que determinaron la puntuación |
| Primera vez visto | Un proceso que abre un archivo sensible que no había abierto antes |

Cada hallazgo lista los motivos que lo produjeron, y su explicación se construye a partir de ellos.

## Alertas

Un hallazgo se convierte en una notificación del portal y en un correo a los propietarios, los administradores y el contacto de seguridad. Un hallazgo en una máquina sin conexión cambia a `full` el repositorio de esa máquina y se entrega cuando vuelve la conectividad, con su hora de detección original.

## Actualizaciones de los detectores

Los parámetros de los detectores se distribuyen como paquetes firmados, y se rechaza un paquete sin firmar o más antiguo. Las instalaciones aisladas de la red reciben el mismo paquete firmado con `rdc server bundle`, salvo que se pase `--no-models`.

## Siguientes pasos

1. Abre una investigación sobre el repositorio para ver los flujos marcados en la línea de tiempo.
2. Declara un incidente para congelar las pruebas ([Respuesta a incidentes](/es/docs/incident-response)).

## Relacionado

- [Análisis forense](/es/docs/forensics)
- [Respuesta a incidentes](/es/docs/incident-response)
