---
title: "La CLI y el agente de servidor"
description: "Qué se ejecuta en la estación de trabajo, qué se ejecuta en el servidor y por qué el trabajo diario solo necesita rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: es
sourceHash: "fc35718b4066450d"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# La CLI y el agente de servidor

Rediacc tiene dos partes. La CLI `rdc` se ejecuta en la estación de trabajo, y el agente de Rediacc se ejecuta en cada servidor. Solo `rdc` se instala a mano. Todas las tareas se inician desde `rdc`.

| | rdc | Agente de Rediacc |
|---|-----|-------|
| **Se ejecuta en** | La estación de trabajo | Cada servidor |
| **Se conecta vía** | SSH | Recibe el trabajo de `rdc` |
| **Usado por** | Todos | Lo dirige `rdc`, no hay nada que manejar a mano |
| **Instalación** | Se instala a mano | Lo instala y lo mantiene actualizado `rdc` |

> El trabajo diario se hace por completo en `rdc`.

## Cómo Funcionan Juntos

Cada comando de `rdc` hace todo el trabajo desde la estación de trabajo:

1. Lee la configuración local (`~/.config/rediacc/rediacc.json`)
2. Se conecta al servidor mediante SSH
3. Actualiza el agente de Rediacc en el servidor si hace falta una versión más reciente
4. Ejecuta la operación en el servidor
5. Devuelve el resultado al terminal

El flujo de trabajo no incluye ninguna sesión SSH manual ni ningún paso de instalación en el servidor.

## Usa `rdc` para el Trabajo Normal

Todas las tareas comunes se realizan a través de `rdc` en la estación de trabajo:

```bash
# Configurar un nuevo servidor
rdc machine setup server-1

# Crear e iniciar un repositorio
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Detener un repositorio
rdc repo down my-app

# Verificar el estado de la máquina
rdc machine health server-1
```

Consulta el [Inicio Rápido](/es/docs/quick-start) para un recorrido completo.

Para abrir una shell interactiva en un servidor, usa `rdc term connect server-1`. Un pequeño conjunto de comandos para trabajar directamente en el servidor, como la recuperación de emergencia cuando la estación de trabajo no puede conectarse, figura en la [Referencia del Servidor](/es/docs/server-reference). Necesitan privilegios de root (`sudo`).

## Experimental: `rdc ops` (VMs Locales)

`rdc ops` gestiona un clúster de VMs locales en la estación de trabajo:

```bash
rdc ops setup              # Instalar prerrequisitos (KVM o QEMU)
rdc ops up --basic         # Iniciar un clúster mínimo
rdc ops status             # Verificar el estado de las VMs
rdc ops ssh --vm-id 1  # Conectarse por SSH a la VM puente
rdc ops ssh --vm-id 1 -c hostname  # Ejecutar un comando en la VM puente
rdc ops down               # Destruir el clúster
```

> Funciona a través del adaptador local.

Estos comandos se ejecutan localmente, no mediante SSH. Consulta [VMs Experimentales](/es/docs/experimental-vms) para la documentación completa.

## Nota sobre el Rediaccfile

Un `Rediaccfile` inicia y detiene sus servicios con `renet compose -- ...`, un comando del agente de Rediacc. Las funciones del Rediaccfile se ejecutan en el servidor, donde el agente ya está instalado, así que el mismo archivo funciona en todas las máquinas.

Desde la estación de trabajo, inicia y detén cargas de trabajo con `rdc repo up` y `rdc repo down`.
