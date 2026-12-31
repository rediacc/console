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
sourceHash: "3d13867263b71051"
sourceCommit: "fbaba986ab16064d5a009ec985e70b8ca47ba65d"
---

# Avisos de seguridad: comprobaciones y correcciones

La comprobación de exposición dice si un repositorio está afectado. Las estrategias siguientes son las correcciones definidas para un repositorio afectado, cada una con su pérdida de datos indicada. La tarjeta de preguntas que las ofrece en el agente y la aprobación de una corrección por un administrador del equipo ([Avisos de seguridad](/es/docs/security-advisories#approvals)) están planificadas y aún no conectadas: hoy una estrategia se ejecuta con los comandos `rdc` que nombra.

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
| Corregir en un fork y después promover | El fork se promueve y los datos antiguos se conservan como un fork de respaldo | Las escrituras entre el fork y la promoción |
| Promover con congelación de escrituras | Se congelan las escrituras, se corrige y se promueve un fork final, y después se reanudan las escrituras | Ninguna. El tiempo de inactividad equivale a la congelación |
| Promover con puesta al día | Los cambios posteriores al fork se fusionan antes de la promoción | Posible, porque la fusión trabaja con archivos. No para repositorios con volúmenes de bases de datos; nada lo impone todavía |
| Blue-green por cambio de ruta | El tráfico pasa al fork corregido y puede volver al instante | Las escrituras que el fork no vio |
| Canario | Una parte ponderada del tráfico va primero a la imagen corregida. Solo repositorios de clúster | Ninguna |
| Copia de seguridad primero | Copia, aplicar en el sitio y restaurar si falla | Una restauración pierde las escrituras posteriores |
| Mitigar sin actualizar | Un cambio de configuración elimina el desencadenante | Disponibilidad, no datos |
| Omitir, posponer o aceptar el riesgo | El estado del caso cambia con un motivo | Ninguna |

## Antes de un fork de ensayo

Planificado: el agente hará dos preguntas antes de un fork de ensayo, recomendará la opción más restrictiva y mostrará su mensaje de corrección en solo lectura en el chat como "Prompt from Rediacc, revision N". Hasta entonces ambas se fijan a mano:

1. **Salida de red** del fork: un fork nuevo recibe `registry`, así que el propio fork no llega a nada exterior y solo su demonio de Docker descarga imágenes. El propio fork puede seguir resolviendo nombres a través de los servidores de nombres de su máquina, y `none` también pone fin a eso. `rdc repo policy set <fork> --egress` fija `none`, `registry`, `open` o una lista de hosts (el fork llega a los hosts indicados), véase [Salida de red de un fork](/es/docs/repositories-limits#fork-egress).
2. **Montaje de datos**: `rdc repo fork --read-only` ejecuta los contenedores del fork sobre una vista de solo lectura de sus datos.

## Elegir

- Prefiere el ensayo cuando el repositorio contiene datos que no se pueden reconstruir.
- Usa una congelación de escrituras cuando no se puede perder ninguna escritura y es aceptable un breve tiempo de inactividad.
- Usa la mitigación cuando todavía no existe una versión corregida.

## Relacionado

- [Avisos de seguridad](/es/docs/security-advisories)
- [Forks](/es/docs/repositories)
- [Copia de seguridad y restauración](/es/docs/backup-restore)
