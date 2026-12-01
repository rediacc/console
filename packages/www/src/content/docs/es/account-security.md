---
title: Seguridad de cuenta y API
description: Autenticación, tokens de API, gestión de sesiones y el modelo de permisos.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: es
sourceHash: "50cebe3f30df6018"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

### Autenticación

Rediacc admite múltiples métodos de autenticación:

![Auth Flow](/img/account-auth-flow.svg)

- **Contraseña**: Inicio de sesión tradicional con correo electrónico y contraseña
- **Magic Link**: Inicio de sesión sin contraseña mediante enlace por correo (expira en 15 minutos)
- **Autenticación de dos factores (2FA)**: Basada en TOTP con códigos de respaldo

Cuando 2FA está habilitado, el inicio de sesión requiere tanto la contraseña (o magic link) como un código TOTP de 6 dígitos.

### Tokens de API

Los tokens de API autentican operaciones de máquina a máquina (activación de licencias CLI, verificaciones de estado).

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

**Alcances:**
- `license:read` -- Consultar el estado de suscripción y licencia
- `license:activate` -- Activar máquinas y emitir licencias de repositorio
- `subscription:read` -- Leer detalles de la suscripción

**Funciones de seguridad:**
- Vinculación de IP: un token solo vale para la dirección IP de su primera solicitud; una dirección nueva requiere una verificación TOTP o un nuevo inicio de sesión (ver más abajo)
- Alcance por equipo: los tokens pueden restringirse a un equipo específico
- Revocación automática: los tokens se revocan cuando el creador es eliminado de la organización

Crear un token:
```bash
# A través del portal: API Tokens > Create
# El valor del token se muestra una vez -- guárdelo de forma segura
```

#### Cuando cambia la dirección IP

Un token vinculado a una dirección IP se rechaza desde cualquier otra, por ejemplo cuando el proveedor de Internet asigna una dirección nueva. La CLI se encarga del traslado:

- **Terminal interactiva con 2FA activada**: la CLI pide el código de 6 dígitos de la app de autenticación, traslada el token a la nueva dirección y vuelve a ejecutar el comando. Los códigos de respaldo no sirven para un traslado.
- **Scripts y CI (sin terminal)**: el comando falla e indica las dos soluciones: ejecutar una vez cualquier comando `rdc` en una terminal interactiva (por ejemplo `rdc auth status`) e introducir el código, o ejecutar `rdc auth login`.
- **2FA desactivada**: el token no se puede trasladar. `rdc auth login` emite uno nuevo y, con la 2FA activada, el próximo traslado solo necesita un código.
- **Códigos incorrectos**: 5 códigos incorrectos en 15 minutos bloquean el traslado, primero durante 5 minutos y luego el doble cada vez, hasta 1 hora. Tras 4 bloqueos, el traslado queda desactivado para ese token hasta el siguiente `rdc auth login`.
- **Los tokens de executor** con vinculación de IP `unbound` o `cloudflare` no se ven afectados.

Cada traslado aparece en el registro de actividad del portal, con la dirección anterior y la nueva.

### Flujo de código de dispositivo

La CLI puede autenticarse en máquinas sin pantalla utilizando el flujo de código de dispositivo:

![Device Code Flow](/img/account-device-code-flow.svg)

```bash
rdc auth login
# Muestra: Ingrese el código XXXX-XXXX-XX en https://www.rediacc.com/account/authorize
# Después de la aprobación, la CLI recibe credenciales automáticamente
```

Vincular una configuración a [Config Storage](/es/docs/config-storage) usa una solicitud aparte que también pasa por el servidor de cuentas. Está ligada a la cuenta con la que ha iniciado sesión el CLI, el enlace guarda sus secretos después del `#` para que no queden en los registros del servidor, y en la página de aprobación el usuario escribe un código de emparejamiento que ve en la terminal. La solicitud caduca a los 10 minutos.

### Config Storage

Para configuración cifrada y sincronizada con el servidor, consulta [Config Storage](/es/docs/config-storage) para la guía completa. Config storage utiliza:
- Una clave de organización que el servidor nunca posee, por lo que nunca descifra una configuración
- Claves de desbloqueo (passkeys con PRF y un código de recuperación) que abren la configuración, y claves de aprobación (cualquier passkey) que aprueban los comandos peligrosos
- Tokens rotativos con rotación por solicitud

La página [Modelo de seguridad](/es/docs/security-model) explica quién puede ver qué, cómo se acotan las claves, cómo se aprueban los comandos y qué se puede recuperar.

### Seguridad de sesión

| Tipo de token | Duración | Almacenamiento | Actualización |
|---------------|----------|----------------|---------------|
| Access Token (JWT) | 15 minutos | Cookie HttpOnly | Automático vía refresh token |
| Refresh Token | 7 días | Cookie HttpOnly | Rotado en cada uso |
| Sesión elevada | 10 minutos | Lado del servidor | Activado por reautenticación |

Las sesiones elevadas son necesarias para operaciones sensibles: cambios de contraseña, cambios de correo electrónico, configuración de 2FA, transferencias de propiedad y acciones administrativas destructivas.

### Modelo de permisos

Rediacc utiliza tres capas de permisos independientes:

![Permission Flow](/img/account-permission-flow.svg)

**Capa 1: Rol del sistema** -- Determina el acceso a los endpoints de administración del sistema.

**Capa 2: Rol de organización** -- Controla lo que un usuario puede hacer dentro de su organización (owner, admin, member).

**Capa 3: Rol de equipo** -- Limita el acceso a recursos específicos del equipo (team_admin, member). Los propietarios y administradores de la organización omiten las verificaciones de rol de equipo.

Cada solicitud de API pasa por todas las capas aplicables en secuencia. Una solicitud a un endpoint de ámbito de equipo debe cumplir con la autenticación de sesión, la membresía de organización y el acceso al equipo.

### Canales de actualización

La CLI admite dos canales de lanzamiento:
- **edge** (predeterminado): Últimas funciones, actualizado en cada lanzamiento
- **stable**: Promovido desde edge tras un período de prueba de 7 días; elige este canal para una cadencia de actualización conservadora

```bash
rdc update --channel stable    # Cambiar a stable
rdc update --channel edge      # Volver a edge
rdc update --status            # Mostrar canal actual
```

### Postura de seguridad de la CLI para agentes de IA

Los agentes de código que invocan `rdc` son una superficie de amenaza real, por lo que los tratamos como un principal separado. Cada invocación de `rdc` se clasifica al inicio como **humano** o **agente** según señales del entorno (CLAUDECODE, GEMINI_CLI, COPILOT_CLI, CURSOR_TRACE_ID, REDIACC_AGENT) más un recorrido de ascendencia Linux `/proc`. La detección es de mejor esfuerzo. Un wrapper determinado puede falsificar variables de entorno, por eso importa la ascendencia. Los agentes obtienen un conjunto de permisos reducido: las mutaciones de configuración sensibles requieren la compuerta de conocimiento (`--current <antiguo>`), `rdc config edit` (interactivo, `--apply`, `--reveal`) se rechaza sin ninguna anulación, y `--reveal` en cualquier comando de visualización está bloqueado. Un agente solo actúa donde la aceptación explícita de un humano y el techo de política lo permiten ambos ([Seguridad de agentes de IA](/es/docs/ai-agents-safety)). Cada decisión (permitir, rechazar o conceder `--reveal`) escribe una línea JSONL encadenada por hash en `~/.config/rediacc/audit.log.jsonl`. Ejecuta `rdc config audit verify` para comprobar la integridad de la cadena.

Consulta [Seguridad y salvaguardas de agentes de IA](/es/docs/ai-agents-safety) para la matriz completa de lo que los agentes pueden y no pueden hacer, ejemplos de la compuerta de conocimiento y la mecánica de anulación de alcance.

### Actividad y sesiones

La página Actividad, en **/account/activity**, responde a quién hizo qué en la cuenta y desde dónde. Enumera las sesiones iniciadas con su dirección IP y dispositivo, cada una con un control **Revocar**, y **Revocar las demás sesiones** cierra todas menos la actual. Debajo de las sesiones está el historial de eventos, con el filtro por tipo, el origen y el actor de cada evento y **Ver detalles** para el registro completo.

El historial es personal o de la organización. El personal muestra solo los eventos del propio miembro. El de la organización muestra los eventos de todos los miembros a propietarios y administradores, y un selector de ámbito lo reduce al equipo actual o a todos los equipos.

### Ajustes de la cuenta

La pestaña Cuenta del cuadro de ajustes, en **/account/settings**, reúne los datos de acceso del propio miembro. Un resumen de seguridad muestra el número de sesiones activas y el último evento de seguridad, con un enlace a Actividad. Después, la página cubre:

- **Perfil.** El nombre de la empresa y el correo de la cuenta; los cambios de correo se verifican por correo.
- **Nombre visible.** Un cambio se envía con un motivo y surte efecto cuando un administrador lo aprueba. Una solicitud pendiente o rechazada se muestra con su nota.
- **Contraseña.** Cambie la contraseña actual o establezca una en una cuenta que solo inicia sesión con enlaces mágicos.
- **Autenticación en dos pasos.** Active una aplicación de autenticación o desactívela confirmando un código de verificación.
- **Informes de fallos.** Si los informes de fallos enviados desde la CLI se comparten con los administradores de la organización, y si la consola ofrece enviar un informe de error cuando un problema de Rediacc provoca un fallo.
