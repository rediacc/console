---
title: "Puntos de control e historial"
description: "Qué guarda un punto de control, cómo leer el historial y los cambios, cómo volver atrás en una copia nueva y cuánto cuesta cada punto de control en tu plan."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: es
sourceHash: "895d77c23b59d58b"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Puntos de control e historial

Un **punto de control** es un estado guardado de un repositorio entero: la aplicación, su base de datos y sus archivos, juntos. `rdc repo commit` crea uno al instante con cualquier tamaño de repositorio, porque un punto de control comparte con la copia de trabajo todos los datos sin cambios. Los puntos de control dan a un operador, o a un agente de IA que trabaje para él, un historial que leer, una forma de ver qué cambió y una forma segura de volver atrás.

## Qué es un punto de control

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

La copia de trabajo debe estar montada y puede estar en ejecución. El punto de control registra un mensaje, un autor, la hora y su punto de control padre, de modo que los puntos de control forman un historial. La copia de trabajo continúa sin cambios. El comando muestra el GUID del punto de control y anota en la configuración local dónde se encuentra.

Un punto de control es de solo lectura. No se puede montar ni arrancar, y nada puede modificarlo después, y eso es lo que lo convierte en un punto fiable al que volver. Para ejecutarlo o editarlo, obtenlo con checkout en una copia nueva (consulta [Volver atrás](#go-back)).

## Coherente ante fallos

Un punto de control de una aplicación en ejecución es coherente ante fallos: contiene lo que dejaría en disco un corte de corriente repentino. Las bases de datos con journal o registro de escritura anticipada (PostgreSQL, MySQL, SQLite y la mayoría de las demás) se recuperan de ese estado en su siguiente arranque, igual que tras un corte de corriente. Las escrituras que siguen en la memoria de la aplicación no están en el punto de control. Para un estado totalmente en reposo, detén la aplicación con `rdc repo down` antes del commit.

## Leer el historial

```bash
rdc repo log my-app:work
```

`log` lista los puntos de control que hay detrás de una copia de trabajo, del más reciente al más antiguo, con el mensaje, el autor y la hora de cada uno. Lee solo los registros del historial, así que no desbloquea nada y sigue siendo rápido por muchos puntos de control que haya.

## Ver qué cambió

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` lista los archivos añadidos, modificados, eliminados o renombrados entre dos estados relacionados, como un punto de control y la copia de trabajo, o dos puntos de control. Funciona sin leer los datos del repositorio, de modo que su coste depende del tamaño del cambio y no del tamaño del repositorio. `--content <path>` muestra un diff por líneas de un archivo de texto. Consulta [rdc repo diff](/es/docs/repo-diff) para ver todas las opciones.

## Volver atrás

Volver atrás nunca sobrescribe nada. `checkout` copia un punto de control en una copia escribible **nueva**, y la copia de trabajo y todos los puntos de control quedan como estaban:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

El primer argumento es el nombre de una rama de la copia de trabajo (consulta [Nombres de rama](#branch-names)) o, sin `--from`, el GUID completo de un punto de control, tal como lo muestran `rdc repo commit` y `rdc repo log`. Escrito como `<guid>@<machine>`, indica además la máquina que guarda el punto de control. Arranca la copia nueva, compruébala y consérvala o elimínala. Cuando deba sustituir a producción, `rdc repo promote my-app:rollback-test` la convierte en el repositorio de producción. Promote es destructivo, ya que sustituye lo que contiene producción, así que modifica un repositorio grand y siempre pide aprobación, un toque de passkey cuando la configuración está en [Almacenamiento de configuración](/es/docs/config-storage).

## Fusionar

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

La fusión es deliberadamente gruesa. Sin `--resolve`, el destino toma el estado de origen entero. Con `--resolve ours` o `--resolve theirs`, los archivos cambiados en un solo lado se toman de ese lado, y los archivos cambiados en ambos lados se toman enteros del lado que indica la opción. No hay fusiones por líneas ni marcadores de conflicto. Consulta [Fusionar y limpiar commits](/es/docs/repo-branching-merge).

## Limpiar

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Nada se elimina automáticamente: no hay política de retención. Un punto de control ocupa disco solo por los datos que cambiaron después de crearlo, pero eso se va sumando, así que el almacenamiento crece con cada punto de control hasta que se ejecuta `gc`. `gc` elimina los puntos de control a los que no llega ningún nombre de rama ni `HEAD`, y solo con `--apply`. No toca lo que un promote ha sustituido, es decir, las entradas etiquetadas como `pre-promote-`.

## Nombres de rama

```bash
rdc repo branch my-app:work --branch before-migration
```

Un nombre de rama apunta al último punto de control de una copia de trabajo, de modo que `checkout` puede usarlo en lugar de un GUID. Los nombres de rama, `HEAD` y el registro de posiciones anteriores viven en la configuración local de la CLI, no en la máquina, la misma división que hace git entre objetos y referencias. Enviar un punto de control a otra máquina envía el punto de control, no sus nombres de rama.

## Para agentes de IA

El [servidor MCP](/es/docs/ai-agents-mcp) ofrece las mismas operaciones como herramientas: `repo_commit`, `repo_log`, `repo_diff` y `repo_checkout`. Un agente puede crear un punto de control antes de un paso arriesgado, leer qué cambió con su trabajo y empezar de nuevo desde un punto de control en una copia nueva, sin tocar producción. Modificar un repositorio de producción sigue rechazándose salvo que una persona lo autorice; consulta [Seguridad y salvaguardas de los agentes de IA](/es/docs/ai-agents-safety).

## Cuánto cuesta un punto de control

Cada punto de control es un repositorio nuevo con su propia licencia, y lo mismo ocurre con cada checkout.

- **Con una cuenta** (plan Gratis o un plan de pago), cada punto de control y cada checkout usa una configuración de servidor de la cuota mensual del plan. Los [límites del plan](/es/docs/subscription-licensing) indican las configuraciones por mes. Un punto de control usa exactamente una configuración, y renovar su licencia más adelante no usa ninguna.
- **Los puntos de control no cuentan para el límite de repositorios.** El límite cuenta solo los repositorios originales, así que un historial largo nunca hace que un plan lo supere.
- **Sin cuenta** (la Licencia gratuita), cada punto de control y cada checkout usa una de las 3 licencias gratuitas que una máquina puede tener a la vez, cada una válida durante 48 horas.

Necesitar más puntos de control es un motivo para pasar a un plan de pago: la cuota de configuraciones más amplia cubre puntos de control frecuentes, por ejemplo uno antes de cada ejecución de un agente.

**Relacionado:** [Ramificación al estilo git](/es/docs/repo-branching), [rdc repo diff](/es/docs/repo-diff), [Tutorial de ramificación](/es/docs/tutorial-branching), [Seguridad y salvaguardas de los agentes de IA](/es/docs/ai-agents-safety).
