---
title: Seguridad de la cuenta y API
description: Métodos de inicio de sesión, tokens de API, sesiones, el modelo de permisos y la autenticación de la CLI.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: es
sourceHash: "a28aac8898e51ee2"
sourceCommit: "20c819c694791599ccb0a976bf9ab52e60e914fe"
---

# Seguridad de la cuenta y API

Rediacc autentica a las personas en el portal, a los scripts y agentes mediante tokens de API, y a la CLI mediante un flujo de código de dispositivo. Tres capas de permisos deciden qué puede hacer cada uno.

## Métodos de inicio de sesión

![Flujo de autenticación](/img/account-auth-flow.svg)

- **Contraseña.** Correo y contraseña.
- **Enlace mágico.** Un enlace sin contraseña enviado por correo, válido durante 15 minutos.
- **Verificación en dos pasos.** Una aplicación de autenticación (TOTP) con códigos de respaldo. Con 2FA activada, para iniciar sesión hacen falta la contraseña o el enlace mágico y un código de 6 dígitos.
- **Cuentas vinculadas.** Una cuenta de Google, GitHub, Microsoft o GitLab vinculada en **Ajustes** inicia sesión sin contraseña. Una sesión iniciada así debe demostrar un factor local, como un código de la aplicación de autenticación, antes de cambiar credenciales. Consulta [Inicio de sesión único y cuentas vinculadas](/es/docs/single-sign-on).

Gestiona el perfil, la contraseña y la 2FA en [Actividad, sesiones y ajustes](/es/docs/account-security-activity).

Cuando la configuración de 2FA muestra los códigos de respaldo, el botón `He guardado mis códigos` registra que están guardados. El botón **Confirmar códigos de respaldo** de la configuración de la cuenta hace lo mismo más tarde. Regenerar los códigos borra la confirmación, y la fila Los códigos de respaldo están guardados de la lista de seguridad la sigue. Los propietarios y administradores de una organización ven el estado de dos pasos de los miembros en [Seguridad de la organización](/es/docs/organization-security).

## Tokens de API

Los tokens de API autentican las operaciones de máquina a máquina, como la activación de licencias y las comprobaciones de estado.

![Ciclo de vida de un token de API](/img/account-api-token-lifecycle.svg)

1. Abre **Credenciales** en el portal y selecciona **+ Crear token**.
2. Elige los ámbitos (scopes) y, si quieres, un equipo.
3. Copia el token. El valor se muestra una sola vez.

Un token queda vinculado a la dirección IP de su primera petición, puede restringirse a un equipo y se revoca cuando su creador deja la organización.

### Cuando cambia la dirección IP

Un token se rechaza desde cualquier dirección que no sea la suya, por ejemplo cuando el proveedor de internet asigna una nueva.

- **Terminal interactiva con 2FA activada.** La CLI pide el código de 6 dígitos, traslada el token a la nueva dirección y repite el comando. Los códigos de respaldo no se aceptan para un traslado.
- **Scripts y CI.** El comando falla e indica dos soluciones: ejecutar una vez cualquier comando `rdc` en una terminal interactiva, como `rdc auth status`, e introducir el código, o ejecutar `rdc auth login`.
- **2FA desactivada.** El token no se puede trasladar. `rdc auth login` emite uno nuevo.
- **Códigos incorrectos.** 5 códigos incorrectos en 15 minutos bloquean el traslado, primero durante 5 minutos y después el doble cada vez, hasta 1 hora. Tras 4 bloqueos, el token no se puede trasladar hasta el siguiente `rdc auth login`.

Cada traslado aparece en el registro de actividad del portal con la dirección anterior y la nueva.

## Iniciar sesión en la CLI

```bash
rdc auth login
```

El comando muestra un código y una dirección como `/account/authorize`. Al aprobar el código en un navegador se completa el inicio de sesión, lo que también funciona en máquinas sin pantalla. Para la automatización, pasa un token con `rdc auth login --token -` o define `REDIACC_TOKEN`.

[Almacenamiento de configuración](/es/docs/config-storage) usa una aprobación aparte, vinculada a la cuenta con la sesión iniciada, que caduca a los 10 minutos. El [modelo de seguridad](/es/docs/security-model) explica quién puede ver qué.

## Sesiones

| Sesión | Duración | Renovación |
|---|---|---|
| Access (acceso) | 15 minutos | Automática mediante la sesión de refresco |
| Refresh (refresco) | 7 días | Se rota en cada uso |
| Elevated (elevada) | 10 minutos | Requiere volver a autenticarse |

Las sesiones elevadas protegen las acciones sensibles: cambios de contraseña y de correo, configuración de la 2FA, traspasos de propiedad y acciones destructivas de administración.

## Capas de permisos

![Flujo de permisos](/img/account-permission-flow.svg)

1. **Rol del sistema.** Acceso a la administración del sistema.
2. **Rol en la organización.** Propietario, administrador o miembro.
3. **Rol en el equipo.** Administrador del equipo o miembro. Los propietarios y administradores de la organización no pasan por las comprobaciones de equipo.

Una petición a un recurso de equipo debe superar todas las capas que le correspondan.

## Agentes de IA

`rdc` clasifica cada invocación como humana o de agente a partir de señales del entorno y de la ascendencia de procesos. Los agentes reciben un conjunto reducido de permisos, y cada decisión se escribe en el registro de auditoría local de la CLI, un archivo en la máquina donde se ejecuta `rdc`. Comprueba el registro con `rdc config audit verify`. La matriz completa está en [Seguridad y salvaguardas de los agentes de IA](/es/docs/ai-agents-safety).

## Relacionado

- [Gestión de cuentas](/es/docs/account-management)
- [Actividad, sesiones y ajustes](/es/docs/account-security-activity)
- [Inicio de sesión único y cuentas vinculadas](/es/docs/single-sign-on)
- [Modelo de seguridad](/es/docs/security-model)
- [Canales de versiones](/es/docs/release-channels)
