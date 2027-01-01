---
title: Registro y sincronización del almacenamiento de configuración
description: "Conecta la CLI al almacenamiento de configuración, también en un servidor sin navegador (con un secreto de máquina), lee sin conexión y restaura versiones."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: es
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Registro y sincronización

`rdc vault enable` conecta la configuración activa de la CLI al almacén cifrado. Una vez conectada, la configuración se sincroniza en cada comando, las lecturas funcionan sin conexión y se pueden restaurar versiones antiguas.

## Conectar la CLI

1. Inicia sesión con `rdc auth login`.
2. Ejecuta `rdc vault enable`. La CLI muestra un enlace y un **código de emparejamiento** como `7KQ2-M9XD-P4RT`.
3. Abre el enlace en un navegador con la sesión iniciada en la misma cuenta y escribe el código de emparejamiento que muestra la terminal.
4. Desbloquea con una clave de desbloqueo.
5. La CLI guarda su clave de dispositivo en el llavero del sistema operativo e informa del éxito.

La solicitud caduca a los 10 minutos, y Ctrl+C la cancela. La CLI y el navegador nunca hablan directamente, así que esto funciona en un servidor sin navegador, en WSL con el navegador en Windows o con un teléfono. Un enlace que haya sido sustituido falla en la comparación del código de emparejamiento y no se libera nada.

Cuando el almacén está vacío, al activarlo se siembra desde la configuración local y se descarga de nuevo para comprobar el recorrido completo. Cuando la copia del servidor aún está vacía, como ocurre tras la primera configuración en el portal, la CLI ofrece subir a ella la configuración local. Cuando el almacén ya tiene contenido, la activación se concilia con él y se aborta ante una divergencia real salvo que se pase `--force`. `--config-id <id>` se asocia a una configuración existente.

## Máquinas sin interfaz

Un servidor o un runner de CI sin navegador se registra con un secreto de máquina.

1. Genera el secreto en la página **Secretos de máquina** con el almacén desbloqueado. El secreto `RM1-` se muestra una sola vez con su id y su ámbito es el equipo seleccionado en el portal.
2. Crea un token de API con el ámbito `config:enroll` para el mismo equipo. El token de otro equipo no puede registrar el secreto.
3. Regístrate:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

El secreto se toma de `REDIACC_MACHINE_SECRET`, o en su defecto de la entrada estándar, o de un aviso oculto, y nunca como argumento de la línea de comandos. Un secreto de máquina actúa como el miembro que lo generó. Revocarlo detiene los nuevos registros y sus tokens.

## Lecturas y escrituras sin conexión

- **Las lecturas funcionan sin conexión** desde una caché cifrada, con una advertencia de obsolescencia que nombra la versión y la hora en caché.
- **Las escrituras requieren el servidor** y fallan de forma cerrada. Un comando que terminó bien significa que el cambio está en el servidor.
- **Las ediciones simultáneas** desde dos máquinas se combinan mediante pull, repetición y push, de modo que una edición simultánea en otro sitio no se sobrescribe.
- **Una configuración local** sin bloque `remote` funciona por completo sin conexión.

## Caché local sellada

Una configuración con el almacén remoto activado se sella en disco de forma predeterminada. Cada secreto del archivo de caché se guarda como texto cifrado bajo una clave aleatoria que reside en el llavero del sistema operativo (Secret Service, Keychain, DPAPI o el llavero del kernel de Linux). Los campos públicos, como los nombres de máquinas y repositorios, siguen siendo legibles, así que listarlos no requiere clave.

- **El sellado ocurre en la siguiente escritura.** Una configuración remota existente se sella la próxima vez que se guarda, incluida una actualización de la caché, y su copia `.bak` se sobrescribe con los bytes sellados. Una configuración local no se sella de este modo.
- **Contraseña maestra opcional.** `rdc config master-password set` añade una contraseña sobre la clave del llavero, y `change` y `remove` la gestionan. La contraseña se lee desde un aviso interactivo o desde `--password-file`, nunca desde una opción con valor.
- **Desactivar el sellado.** `rdc config seal off` mantiene una configuración sin sellar, `rdc config seal on` la vuelve a sellar y `rdc config seal status` muestra el estado.
- **Si se pierde la clave del llavero**, por ejemplo tras un reinicio que vacía el llavero del kernel de Linux, la CLI vuelve a recuperar la configuración del almacén, la sella con una clave nueva e imprime un aviso. Sin conexión, listar sigue funcionando y la lectura de un secreto pide `rdc vault refresh`. El token de API guardado no se puede leer tras una pérdida de clave, así que hay que ejecutar `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` desactiva el sellado.** La clave quedaría en texto plano junto a la configuración, así que las escrituras continúan sin sellar con un aviso, y `rdc config seal on` falla.
- **Desactivar el almacén** con `rdc vault disable` o `--local` quita el sellado de la configuración y elimina la entrada del llavero.

## Qué se sincroniza

Todo lo que hay en una configuración se sincroniza, salvo estos campos locales del dispositivo: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` y `account.e2ePublicKey`.

## Versiones y restauración

El servidor conserva las últimas 50 versiones de cada configuración.

```bash
rdc vault versions
rdc vault restore <version>
```

Una restauración publica el contenido antiguo como una versión nueva encima de la actual, y todos los dispositivos la reciben en su siguiente pull. `rdc vault status` muestra la conexión y `rdc vault disable` la desconecta.

## Relacionado

- [Almacenamiento de configuración](/es/docs/config-storage)
- [Claves y recuperación](/es/docs/config-storage-keys)
- [Estructura de la configuración](/es/docs/architecture-config)
