---
title: Almacenamiento de configuración
description: Sincronización de configuración cifrada en el cliente, con claves de desbloqueo, claves de aprobación y kit de recuperación
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: es
sourceHash: "d7d21ab1892d2c84"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Almacenamiento de configuración

El almacenamiento de configuración mantiene sincronizadas las configuraciones de la CLI de una organización entre dispositivos y miembros del equipo. Una clave de organización cifra en el dispositivo las configuraciones de todos los equipos, y el servidor solo almacena texto cifrado. El servidor nunca posee la clave de organización, por lo que nunca descifra una configuración. La sección [Seguridad](#security) explica exactamente de qué protege esto y de qué no.

## Cómo encajan las claves

- **Clave de organización.** Una clave por organización abre todas las configuraciones. Cada miembro tiene su propia copia sellada.
- **Par de claves personal.** Cada miembro tiene un par de claves personal. La clave de organización se sella con su mitad pública, y las claves de desbloqueo del miembro abren la mitad privada.
- **Claves de desbloqueo.** Una passkey compatible con PRF, o el código de recuperación. Cualquiera de las claves de desbloqueo de un miembro abre la configuración.
- **Claves de aprobación.** Cualquier passkey. Una clave de aprobación firma las aprobaciones de comandos peligrosos y nunca abre la configuración.

## Claves de desbloqueo y claves de aprobación

| Función | Qué passkeys | Qué hace |
|------|----------------|--------------|
| **Clave de desbloqueo** | Una passkey que puede producir un secreto PRF: una YubiKey u otra clave de seguridad FIDO2, un teléfono mediante QR, el llavero de iCloud, Google Password Manager, 1Password | Abre la configuración |
| **Clave de aprobación** | Cualquier passkey, Bitwarden incluido | Aprueba acciones peligrosas con una firma |
| **Código de recuperación** | Un código generado `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` en un kit impreso o descargado | Abre la configuración cuando no hay ninguna passkey a mano |

Por defecto, una passkey hace ambas cosas cuando puede desbloquear. Un miembro puede exigir para sí una clave de aprobación aparte, y una organización puede exigirla para todos, de modo que un portátil desbloqueado nunca baste por sí solo para aprobar un comando peligroso.

Cada miembro conserva el código de recuperación y añade una segunda clave de desbloqueo, por ejemplo una clave de seguridad junto al teléfono, para que perder un dispositivo no suponga quedarse fuera. Las claves de desbloqueo se añaden y se quitan en la página Almacenamiento de configuración sin volver a cifrar nada. Una organización que quiera desbloqueo solo con hardware activa la política **exigir passkey**, que admite únicamente passkeys y códigos de recuperación.

El desbloqueo es por dispositivo: un dispositivo nuevo se desbloquea una vez y, a partir de entonces, las operaciones diarias de la CLI funcionan sin tocar una passkey ni escribir un código de recuperación.

## Requisitos previos

- **Autenticación en dos pasos** activada en la cuenta
- Una **clave de desbloqueo**: un proveedor de passkeys con soporte PRF en el dispositivo, o un teléfono mediante QR
- **Navegador**: Chrome 133+, Edge 133+, Firefox 130+ o Safari 17+

## Configuración

1. Abra **Almacenamiento de configuración** en la barra lateral y haga clic en **Configurar almacenamiento de configuración**.
2. La lista de requisitos verifica el navegador, la 2FA y el estado de la sesión.
3. Registre una clave de desbloqueo y haga clic en **Crear almacén de configuración**. El navegador crea la clave de organización y el par de claves personal, y sella ambos antes de que nada llegue al servidor.
4. Guarde el **kit de recuperación**. La configuración no termina sin él.
5. Añada una segunda clave de desbloqueo y, si la organización lo exige, una clave de aprobación.

### Teléfono mediante QR

Un equipo de escritorio sin autenticador PRF local puede usar un teléfono: el navegador muestra un código QR, el teléfono aprueba la solicitud de passkey mediante WebAuthn híbrido, y el resultado PRF desbloquea igual que una passkey local. Si un resultado PRF no abre la clave, la página pide volver a registrar la passkey en lugar de mostrar un error de descifrado. El PRF híbrido requiere iOS 18.4+ o un Android reciente.

### Kit de recuperación

Cada miembro recibe un kit de recuperación al inscribirse: el nombre del almacén, el correo de la cuenta, la fecha de creación, el código en grupos, un QR del código y los pasos de recuperación. Una comprobación de guardado pide los últimos 4 caracteres del código, o el escaneo de su QR, antes de continuar con la inscripción. Un desbloqueo con el código de recuperación avisa a todos los miembros del almacén, y el miembro conserva entonces el código o lo sustituye.

### Red de seguridad

El servidor se niega a eliminar una clave de desbloqueo, quitar a un miembro o aceptar que un miembro se marche cuando eso dejaría el almacén con menos de dos titulares de clave y sin código de recuperación. Los secretos de máquina y las concesiones a agentes no cuentan como titulares de clave. Si el último titular de clave pierde todas las claves de desbloqueo y el kit, el almacén no se puede recuperar.

## Compatibilidad de proveedores PRF

| Proveedor | Clave de desbloqueo (PRF) | Clave de aprobación | Plataformas |
|----------|:----------------:|:------------:|-----------|
| YubiKey / claves de seguridad FIDO2 | ✅ | ✅ | Windows 11, macOS, Linux |
| Llavero de iCloud | ✅ | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | ✅ | Android |
| 1Password | ✅ | ✅ | Android, iOS |
| Dashlane | ✅ | ✅ | Multiplataforma |
| Extensión de Bitwarden | ❌ | ✅ | Multiplataforma |
| Windows Hello | ❌ | ✅ | Windows |

## Aprobaciones

Un comando peligroso es el que modifica o elimina datos en una máquina o repositorio.

- **Modo seguro (por defecto).** Cada comando peligroso pide un toque con la clave de aprobación. La aprobación cubre exactamente ese comando, una sola vez: un parámetro modificado o una segunda ejecución vuelve a preguntar.
- **Dangerously allow.** Desactivado por defecto; un propietario o administrador de la organización lo activa para la organización. Un miembro lo enciende entonces de 15 minutos a 8 horas con una aprobación. Un banner permanece en todas las páginas hasta que termina, y termina antes si la configuración se bloquea.
- **Siempre pregunta.** Los cambios en repositorios grand, la eliminación de repositorios completos y todo comando que proponga una IA piden aprobación en cualquier modo.
- **Rutinas programadas.** Las comprobaciones de seguridad y CVE, los backups y los chequeos de salud se ejecutan por su cuenta solo para los tipos de corrección que un administrador aprobó para ellos, en las máquinas y repositorios aprobados para ellos. Todo lo demás espera a una persona.

## Miembros

Los miembros se gestionan en **Almacenamiento de configuración → Miembros**.

- **Añadir un miembro.** El miembro nuevo crea un par de claves personal en el navegador. El navegador desbloqueado de un administrador le sella la clave de organización.
- **Código de verificación.** La página de miembros muestra un código de verificación corto para cada miembro, y el miembro ve el mismo código en su propia página de claves. Comparar ambos confirma que la clave que entregó el servidor es la del propio miembro.
- **Quitar a un miembro.** Sus claves y tokens se eliminan al instante (requiere 2FA y reautenticación). No recibe nada después del siguiente cambio de clave.

Las configuraciones del almacén se acotan por equipo, y ese acotamiento es **control de acceso del lado del servidor, no aislamiento criptográfico**: una clave de organización cifra las configuraciones de todos los equipos, y el servidor hace cumplir qué equipos puede leer un miembro.

## Cambio de clave

Cambiar la clave de organización (en la página Almacenamiento de configuración, o con `rdc vault rotate-key`):

- Sella la clave nueva para todos los miembros actuales de forma automática. Los miembros conservan sus claves de desbloqueo y su código de recuperación y no necesitan una invitación nueva.
- Vuelve a cifrar cada configuración, su historial y su política, y sustituye el secreto propio del servidor.
- No da nada a los miembros eliminados.
- Termina los secretos de máquina y las concesiones a agentes, que se emiten de nuevo.

Una organización puede elegir en su lugar **volver a invitar tras un cambio de clave**: la clave nueva va solo al administrador, y cada uno de los demás miembros se une de nuevo mediante una invitación.

## Inscripción headless del CLI

Una máquina sin navegador (un servidor, un runner de CI, un servicio de comandos autoalojado) se inscribe con un secreto de máquina:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Requisitos:

- Un **secreto de máquina** generado en la página Secretos de máquina mientras el almacén está desbloqueado. El secreto `RM1-` se muestra una sola vez junto con su id, y se acota a la organización, a un equipo o a una configuración.
- Un **token de API con el alcance `config:enroll`**.

El secreto sale de `REDIACC_MACHINE_SECRET`; si no, de la entrada estándar; si no, de un aviso oculto. Nunca es un argumento de línea de comandos. Un secreto de máquina actúa como el miembro que lo generó, y revocarlo en la página Secretos de máquina detiene las inscripciones nuevas y sus tokens.

## Cómo llegan las claves a la CLI

`rdc vault enable` entrega una clave de dispositivo a la CLI a través del servidor de la cuenta. La CLI y el navegador nunca hablan entre sí, así que funciona igual en un servidor sin navegador, en WSL con el navegador en Windows o con un teléfono.

1. Inicie sesión en la CLI con `rdc auth login`. El servidor vincula la solicitud a esa cuenta.
2. La CLI imprime un enlace y un **código de emparejamiento** como `7KQ2-M9XD-P4RT`. El enlace guarda sus secretos tras el `#`, que los navegadores nunca envían a un servidor.
3. Abra el enlace en un navegador con la sesión iniciada en la misma cuenta y escriba el código de emparejamiento del terminal.
4. Desbloquee con una clave de desbloqueo. El navegador sella una clave de dispositivo para la CLI, y el servidor retransmite un blob que no puede leer.
5. La CLI guarda la clave de dispositivo en el llavero del sistema operativo e informa del éxito.

La solicitud caduca a los 10 minutos, y **Ctrl+C** en la CLI la cancela. El código de emparejamiento se deriva de la clave que va dentro del enlace, de modo que un enlace sustituido falla la comparación y no se libera nada.

## Activación y lecturas sin conexión

`rdc vault enable` conecta la configuración activa con el almacén. Si el almacén está vacío, la activación lo inicializa con la configuración local y la vuelve a descargar para comprobar el recorrido completo. Si el almacén ya tiene contenido, la activación lo concilia y aborta ante una divergencia real, salvo que se pase `--force`.

Una vez activada, la configuración mantiene una caché de lectura cifrada:

- **Las lecturas funcionan sin conexión**, con un aviso de obsolescencia en stderr que indica la versión y la hora en caché.
- **Las escrituras requieren el servidor y fallan en cerrado.** Si un comando de escritura tuvo éxito, el cambio está en el servidor.
- **Las ediciones concurrentes** desde dos máquinas se resuelven con pull, repetición y push, de modo que una edición simultánea en otro lugar no se sobrescribe.
- **Una configuración local** (sin bloque `remote`) funciona totalmente sin conexión.

## Qué se sincroniza

Todo lo que hay en una configuración se sincroniza, incluido el ID de red de cada repositorio, salvo estos campos locales del dispositivo: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier` y los campos de inicio de sesión `account.accountServer` y `account.e2ePublicKey`.

## Versiones y restauración

El servidor conserva las últimas 50 versiones de cada configuración.

```bash
rdc vault versions
rdc vault restore <version>
```

Una restauración publica el contenido antiguo como una versión nueva sobre la actual, y cada dispositivo la recibe en su siguiente pull.

## En el navegador

- La clave de organización permanece dentro de un worker en segundo plano del navegador y no se puede exportar. Un solo desbloqueo sirve a todas las pestañas abiertas.
- Las páginas muestran los secretos enmascarados. Se revela un valor cada vez, durante 2 minutos.
- La configuración se bloquea a petición, al cerrar sesión o tras el tiempo de inactividad que elija el miembro (de 5 minutos a 4 horas, 30 por defecto), con el tope máximo de la organización. Un bloqueo también termina las sesiones de comandos y Dangerously allow.

## Seguridad

**Qué está protegido.** Las configuraciones almacenadas son confidenciales frente a un compromiso del almacenamiento y del código del servidor: el servidor no tiene clave de organización, ni secreto de desbloqueo, ni clave privada. Cada configuración está vinculada a su almacén, equipo y versión, así que el servidor no puede cambiar ni alterar ninguna sin ser detectado.

**Lo que ningún diseño puede impedir.** Las herramientas de desarrollo en el propio navegador desbloqueado de una persona, un script que se ejecuta en la página mientras está desbloqueada, una aplicación web maliciosa servida por un servidor no fiable y las extensiones del navegador con acceso a la página.

| El servidor puede | El servidor no puede |
|---|---|
| Ver ids de configuración, equipos, números de versión, marcas de tiempo, tamaños de blob, número y tipo de campos y direcciones IP de clientes | Ver nombres de máquinas, repositorios o almacenamientos (están ocultos) ni ningún valor de configuración |
| Rechazar, retrasar o eliminar configuraciones y su historial | Servir el contenido de una configuración como si fuera de otra, ni editarlo, sin que el dispositivo lo detecte |
| Servir una versión antigua a un dispositivo que nunca vio una más reciente | Servir a la CLI una versión más antigua que otra que ya vio |

Otras salvaguardas:

- **Eliminar exige conocimiento.** Quitar un valor confirmado exige demostrar que se conocía el valor, de modo que un agente con acceso parcial no puede descartar campos en silencio.
- **Tokens rotativos.** Cada solicitud rota el token de configuración; un token queda vinculado a la dirección IP de su primer uso y caduca a los 7 días.
- **Revocación.** Quitar a un miembro elimina sus claves y tokens al instante; lo que ya descargó permanece en su dispositivo, y el siguiente cambio de clave impide que una clave que conserve abra versiones posteriores.

## Solución de problemas

| Error | Causa | Solución |
|-------|-------|-----|
| PRF no compatible | La passkey no puede producir un secreto PRF | Úsela como clave de aprobación; desbloquee con un proveedor PRF o con un teléfono mediante QR |
| X25519 no compatible | Versión del navegador demasiado antigua | Actualice a Chrome 133+, Edge 133+, Firefox 130+ o Safari 17+ |
| Ya configurado | Ya existe un almacén para la organización | Gestiónelo en /account/config-storage |
| Token caducado | Sin actividad durante 7 días, o la máquina cambió de red | Se renueva mediante el inicio de sesión; si no, ejecute `rdc auth login` o `rdc vault enable` |
| La configuración volvió en una versión más antigua | El servidor devolvió una copia más antigua que la que este dispositivo ya vio | Reintente e informe si persiste |
| No se puede quitar al último miembro | Bloquearía el almacén de forma permanente | Añada antes otro miembro |
| Aprobación rechazada | El comando cambió después de la aprobación, o la aprobación ya se usó | Ejecute el comando de nuevo y apruébelo |

## Páginas relacionadas

- [Modelo de seguridad](/es/docs/security-model), quién puede ver qué, alcance de las claves, aprobaciones y recuperación
- [Consola web](/es/docs/web-console), desbloqueo en el navegador y ejecución de comandos
- [Proxy y Executor](/es/docs/proxy-and-executor), cómo ejecuta un comando el servicio de comandos
