---
title: Reglas de seguridad
description: "Cifrado, credenciales, sandbox y políticas de seguridad del host para los repositorios de Rediacc."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: es
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Reglas de seguridad

Los repositorios están cifrados en reposo y aislados entre sí. Algunas consecuencias afectan a cómo trabajan las aplicaciones y los operadores, y se reúnen aquí.

## Cifrado y credenciales

- **El cifrado es obligatorio** en los repositorios estándar, y cada repositorio tiene su propia clave.
- **Las credenciales viven en la configuración de la CLI**, `~/.config/rediacc/rediacc.json` para la configuración predeterminada. Perder la configuración significa perder el acceso a los volúmenes cifrados, así que haz una copia de seguridad.
- **Nunca subas credenciales a un repositorio de código.** Usa `env_file`, secretos por repositorio (consulta [Repositorios](/es/docs/repositories-secrets)) y secretos generados en `up()`.
- **Aislamiento.** El daemon de Docker, la red y el almacenamiento de cada repositorio están separados de los de todos los demás repositorios de la máquina.

## Sandbox

Los agentes de IA trabajan por defecto en modo solo fork. Cada repositorio tiene su propia clave SSH, y cada conexión está en un sandbox: los demás repositorios son ilegibles, las escrituras en el directorio personal son por repositorio y el kernel hace cumplir el límite.

`sudo` falla dentro de un sandbox con `no new privileges flag is set`. Es deliberado: el sandbox prohíbe la elevación de privilegios, y el propietario del repositorio ya tiene todos los permisos necesarios dentro del repositorio. Ejecuta el trabajo privilegiado del host fuera del sandbox, o desde `up()` en un Rediaccfile desplegado con `rdc repo up`.

## Políticas de seguridad del host

`rdc machine setup` no instala ninguna política de SELinux ni perfil de AppArmor personalizados. Los contenedores se ejecutan bajo la política predeterminada del host en todos los sistemas operativos compatibles. Los hosts que necesiten un confinamiento más estricto en la capa de contenedores deben configurarlo antes de desplegar.

| SO | Política predeterminada |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor con el perfil estándar de contenedores de Docker |
| Fedora 43, Oracle Linux 10 | SELinux en modo enforcing, contexto de contenedor estándar; sin política adicional |
| Debian 13 | AppArmor disponible pero no aplicado a todos los dominios; el perfil de Docker se sigue aplicando |

Un servicio solo sale del perfil de AppArmor cuando su archivo compose indica `security_opt: [apparmor=unconfined]`. Si la configuración falla por denegaciones de SELinux, consulta [Solución de problemas](/es/docs/troubleshooting).

## Relacionado

- [Reglas de Rediacc](/es/docs/rules-of-rediacc)
- [Requisitos](/es/docs/requirements)
- [Modelo de seguridad](/es/docs/security-model)
