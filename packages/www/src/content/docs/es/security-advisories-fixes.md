---
title: "Avisos de seguridad: comprobaciones y correcciones"
description: "La comprobación de exposición y las estrategias de corrección que ofrece el agente para un repositorio afectado, qué hace cada una con los datos y las preguntas previas a un fork de ensayo."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: es
sourceHash: "66174d75f0915d59"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Avisos de seguridad: comprobaciones y correcciones

La comprobación de exposición dice si un repositorio está afectado. Cuando lo está, el agente ofrece las estrategias adecuadas, con la recomendada en primer lugar, como una tarjeta de pregunta con un campo para una respuesta propia. La pérdida de datos se indica en cada opción. Un administrador del equipo responde a la tarjeta ([Avisos de seguridad](/es/docs/security-advisories#approvals)).

## Comprobación de exposición

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

La comprobación ejecuta la sonda del aviso contra los contenedores, sin ninguna llamada a un modelo. Una sonda lee una versión, un valor de entorno, una coincidencia de configuración o la exposición de un contenedor, usando solo binarios de una lista permitida, y su firma se verifica antes. Cada contenedor recibe un veredicto.

| Veredicto | Significado |
|---|---|
| Expuesto | Afectado y accesible |
| Vulnerable, inaccesible | Afectado pero no accesible |
| No afectado | No afectado |
| Desconocido | No se pudo leer; nunca se trata como seguro |

El comando termina con `1` cuando no se pudo leer un repositorio.

## Estrategias

| Estrategia | Qué ocurre | Pérdida de datos |
|---|---|---|
| Ensayar en un fork y después aplicar en el sitio | La corrección se ejecuta primero en un fork y después en el repositorio tras una instantánea. Recomendada | Ninguna si sale bien. Una reversión pierde las escrituras posteriores |
| En el sitio con una instantánea | Instantánea, aplicar, verificar. Para subidas de nivel de parche | Una reversión pierde las escrituras posteriores |
| Corregir en un fork y después promover | El fork se promueve y los datos antiguos se conservan como un fork de respaldo | Las escrituras entre el fork y la promoción. La tarjeta indica el intervalo en minutos |
| Promover con congelación de escrituras | Se congelan las escrituras, se corrige y se promueve un fork final, y después se reanudan las escrituras | Ninguna. El tiempo de inactividad equivale a la congelación |
| Promover con puesta al día | Los cambios posteriores al fork se fusionan antes de la promoción | Posible, porque la fusión trabaja con archivos. Desactivada para repositorios con volúmenes de bases de datos |
| Blue-green por cambio de ruta | El tráfico pasa al fork corregido y puede volver al instante | Las escrituras que el fork no vio |
| Canario | Una parte ponderada del tráfico va primero a la imagen corregida. Solo repositorios de clúster | Ninguna |
| Copia de seguridad primero | Copia, aplicar en el sitio y restaurar si falla | Una restauración pierde las escrituras posteriores |
| Mitigar sin actualizar | Un cambio de configuración elimina el desencadenante | Disponibilidad, no datos |
| Omitir, posponer o aceptar el riesgo | El estado del caso cambia con un motivo | Ninguna |

## Antes de un fork de ensayo

El agente hace dos preguntas, y se recomienda la opción más restrictiva:

1. **Salida de red** del fork: solo el registro, el registro más los hosts de una lista, internet abierto o ninguna.
2. **Montaje de datos**: si los datos del fork se montan en solo lectura.

El mensaje principal de la corrección aparece en solo lectura en el chat como "Prompt from Rediacc, revision N".

## Elegir

- Prefiere el ensayo cuando el repositorio contiene datos que no se pueden reconstruir.
- Usa una congelación de escrituras cuando no se puede perder ninguna escritura y es aceptable un breve tiempo de inactividad.
- Usa la mitigación cuando todavía no existe una versión corregida.

## Relacionado

- [Avisos de seguridad](/es/docs/security-advisories)
- [Forks](/es/docs/repositories)
- [Copia de seguridad y restauración](/es/docs/backup-restore)
