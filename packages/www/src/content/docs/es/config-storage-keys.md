---
title: Claves y recuperación del almacenamiento de configuración
description: Claves de desbloqueo, claves de aprobación, el kit de recuperación, los miembros y el cambio de la clave de la organización
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: es
sourceHash: "4b0fbbc67679a59f"
sourceCommit: "bb7011f71a5759fd627296e13f316a393f0b2659"
---

# Claves y recuperación

Cada miembro abre la configuración con sus propias claves de desbloqueo y aprueba los comandos peligrosos con una clave de aprobación. Esta página cubre los tipos de clave, el kit de recuperación, la gestión de miembros y el cambio de la clave de la organización. Para la puesta en marcha, consulta [Almacenamiento de configuración](/es/docs/config-storage).

## Tipos de clave

| Función | Qué passkeys | Qué hace |
|---|---|---|
| **Clave de desbloqueo** | Una passkey que genera un secreto PRF | Abre la configuración |
| **Clave de aprobación** | Cualquier passkey | Firma las aprobaciones de comandos peligrosos |
| **Código de recuperación** | Código `RC1-` del kit de recuperación | Abre la configuración cuando no hay ninguna clave de desbloqueo a mano |

Una organización puede activar **Exigir llaves de acceso** en la página Bóveda. Los miembros desbloquean entonces con una passkey, y el código de recuperación es la única otra vía. Las claves de desbloqueo se añaden y se quitan en la página Bóveda sin volver a cifrar nada.

## Compatibilidad de passkeys

| Proveedor | Clave de desbloqueo | Clave de aprobación |
|---|:---:|:---:|
| YubiKey y otras llaves de seguridad FIDO2 | Sí | Sí |
| iCloud Keychain (macOS 15+, iOS 18+) | Sí | Sí |
| Google Password Manager | Sí | Sí |
| 1Password, Dashlane | Sí | Sí |
| Extensión de Bitwarden | No | Sí |
| Windows Hello | No | Sí |

Un ordenador de escritorio sin un autenticador PRF local puede usar un teléfono: el navegador muestra un código QR y el teléfono aprueba la solicitud. El PRF híbrido necesita iOS 18.4+ o un Android actual.

## Kit de recuperación

Cada miembro recibe un kit al registrarse con el nombre del almacén, el correo de la cuenta, el código, un QR del código y los pasos de recuperación. Una comprobación de guardado pide los 4 últimos caracteres del código o el escaneo de su QR antes de continuar con el registro. Usar el código de recuperación avisa a todos los miembros del almacén, y el miembro puede entonces conservar el código o sustituirlo.

## Protección contra el bloqueo

El servidor rechaza eliminar una clave de desbloqueo, quitar a un miembro o aceptar que un miembro se vaya cuando eso dejaría menos de dos titulares de claves y ningún código de recuperación. Los secretos de máquina y las concesiones de agentes no cuentan como titulares de claves. Si el último titular de claves pierde todas sus claves de desbloqueo y el kit, el almacén no se puede recuperar.

## Miembros

Gestiona los miembros en la página **Miembros de la bóveda** del portal.

1. **Add.** El nuevo miembro crea un par de claves en el navegador, y el navegador desbloqueado de un administrador sella la clave de la organización para él.
2. **Verify.** Antes de compartir la clave, el miembro lee el código de su propia pantalla, por teléfono o en persona, y el administrador lo escribe. Después el administrador lee el código de la bóveda y el miembro lo escribe antes de abrir la clave. El portal muestra ambos códigos en la página de los métodos de desbloqueo.
3. **Remove.** Las claves y los tokens del miembro se eliminan al instante. Se exigen la verificación en dos pasos y volver a autenticarse.

## Cambiar la clave de la organización

Usa la página Bóveda o ejecuta:

```bash
rdc vault rotate-key
```

- La nueva clave llega a cada miembro cuyo código escribió el administrador. Cada uno escribe en su próximo desbloqueo el código de la bóveda que le lee el administrador. A los demás se los vuelve a invitar.
- Un administrador que desbloquea con una passkey guarda primero un kit de recuperación nuevo. El anterior vale hasta que termina el cambio.
- Todas las configuraciones, su historial y su política se vuelven a cifrar.
- Los miembros eliminados no reciben nada.
- Los secretos de máquina y las concesiones de agentes terminan y hay que emitirlos de nuevo.

Una organización puede elegir en su lugar **Volver a invitar tras el cambio de clave**: la nueva clave va solo al administrador, y todos los demás miembros se incorporan de nuevo mediante una invitación.

## Relacionado

- [Almacenamiento de configuración](/es/docs/config-storage)
- [Seguridad](/es/docs/config-storage-security)
- [Modelo de seguridad](/es/docs/security-model)
