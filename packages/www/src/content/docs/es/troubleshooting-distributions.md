---
title: "Solución de problemas: distribuciones"
description: "Corrige las denegaciones de SELinux y AppArmor, los errores del gestor de paquetes y un módulo del kernel que falta en los sistemas operativos de servidor compatibles."
category: Guides
tags:
  - operations
subcategory: operations
order: 10.1
language: es
sourceHash: "e515b837e4077ee5"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Solución de problemas: distribuciones

Los sistemas operativos de servidor compatibles son Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 y Oracle Linux 10 ([Requisitos](/es/docs/requirements)). Se diferencian en la política de seguridad y el gestor de paquetes. La mayoría de las configuraciones funcionan sin cambios; los casos siguientes cubren las excepciones.

## Denegaciones de SELinux

Fedora 43 y Oracle Linux 10 ejecutan SELinux en modo enforcing. La configuración no instala ninguna política personalizada. Cuando la configuración falla con denegaciones de acceso, búscalas en el registro de auditoría:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Si una denegación nombra una ruta de archivo, vuelve a etiquetarla con `restorecon -v /path` en lugar de desactivar SELinux. Para descartar o confirmar SELinux de forma temporal, ejecuta `sudo setenforce 0` y después `sudo setenforce 1` cuando el reetiquetado se mantenga.

## Denegaciones de AppArmor

Ubuntu 24.04 y openSUSE Leap 16.0 ejecutan AppArmor. Cuando se bloquea un contenedor, busca la denegación:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

El punto de control y la restauración es el caso conocido: los contenedores etiquetados con `rediacc.checkpoint=true` se ejecutan sin confinamiento automáticamente. No hace falta ninguna otra configuración de perfiles. Consulta [Reglas de Rediacc](/es/docs/rules-of-rediacc).

## Errores del gestor de paquetes

| SO | Error | Solución |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Una caché va brevemente por detrás. Reintenta `apt-get update` tras unos 15 segundos |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Metadatos del repositorio obsoletos. Ejecuta `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Ejecuta una vez `sudo zypper refresh rediacc` |

## Falta un módulo del kernel

En RHEL 10, Rocky Linux 10 y AlmaLinux 10, `rdc machine setup` se detiene con un mensaje que contiene `failed to load` y `module`. Falta un módulo del kernel que Rediacc necesita para su almacenamiento.

El kernel de serie de RHEL 10 se distribuye sin este módulo, lo que es una decisión de la distribución y no un fallo de Rediacc. Usa en su lugar Oracle Linux 10: su Unbreakable Enterprise Kernel predeterminado lo incluye. Consulta [Requisitos](/es/docs/requirements).

## Relacionado

- [Solución de problemas](/es/docs/troubleshooting)
- [Requisitos](/es/docs/requirements)
