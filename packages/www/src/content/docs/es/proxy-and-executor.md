---
title: Proxy y ejecutor
description: Cómo se ejecutan los comandos del navegador y de los clientes ligeros a través de un servicio de comandos que prueba su identidad y solo ve lo que cada comando necesita
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: es
sourceHash: "0d448b1249e0eae7"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Proxy y ejecutor

Por defecto, `rdc` se ejecuta en la máquina del operador con su configuración y sus claves SSH, y se conecta a los servidores directamente. El modelo de proxy lo divide en dos: un cliente ligero y un **servicio de comandos** (el executor) que hace el trabajo. El botón Ejecutar de la [consola web](/es/docs/web-console) y la opción `--proxy` de la CLI son clientes ligeros, y ambos hablan el mismo protocolo de red.

## Intención del comando

Un cliente ligero envía la intención del comando: un identificador del comando (su ruta en el contrato de la CLI, por ejemplo `repo up`) más los parámetros. El servicio de comandos busca el comando en el mismo contrato, lo resuelve a la función subyacente del lado del servidor y lo ejecuta a través de su propia conexión SSH. La salida vuelve al cliente en streaming.

El servicio de comandos es la propia CLI, iniciada como servidor con `rdc serve`. Tiene dos ubicaciones posibles:

- **`--mode daemon`**: se ejecuta en un host que controla la organización, inscrito en modo headless como cualquier CLI (véase [Almacenamiento de configuración](/es/docs/config-storage)), de modo que deriva la clave de configuración por sí mismo. SSH nunca sale de la red de la organización y ningún sistema de Rediacc ve un secreto.
- **`--mode container`**: se ejecuta en un contenedor con clave de la organización, alojado por región. No guarda ninguna clave de configuración y recibe solo lo que cada comando necesita.

## Sesiones con el servicio alojado

El servicio de comandos alojado nunca recibe la clave de la organización. Cada sesión funciona así:

1. **Identidad probada.** El servicio abre la sesión con una oferta firmada con su clave de identidad. El navegador y la CLI verifican la firma con las claves fijadas en su propio código y comprueban la sesión, la organización, la región de destino y la caducidad. Una oferta reescrita no pasa la comprobación y no se sella nada para ella.
2. **Clave de sesión vinculada.** El cliente y el servicio acuerdan una clave de sesión vinculada a la sesión, la organización y el destino, de modo que nada sellado para una sesión se abre en otra.
3. **Material por comando.** Para cada comando, el navegador sella el comando, su aprobación y solo los secretos que ese comando necesita (la dirección y la clave SSH de la máquina de destino, la credencial del repositorio). El servicio los descarta cuando el comando termina.
4. **Salida sellada.** La salida vuelve sellada con la misma clave de sesión. El servidor de la cuenta y el edge solo transportan texto cifrado.
5. **Límites.** Una sesión termina tras 30 minutos de inactividad, como máximo a las 8 horas, y cuando la configuración se bloquea en el navegador.

Los comandos peligrosos llevan una aprobación firmada con la clave de aprobación del miembro para exactamente ese comando, y el servicio ejecuta cada aprobación una sola vez. El trabajo desatendido, como las rutinas programadas y las concesiones a agentes, recibe solo las máquinas y los repositorios aprobados para él.

La misma identidad de usuario recorre todos los tramos (abrir la sesión, sellar el material, ejecutar los comandos). El servidor de la cuenta nunca reenvía su propia credencial al servicio. Para cada tramo emite un token de corta duración atribuido al usuario real y vuelve a comprobar su pertenencia cada vez.

La mitad `state` de una configuración (datos de ejecución locales del host) nunca llega al servicio.

## Solo máquinas conocidas

El servicio de comandos rechaza una máquina sin identidad de host registrada (`SSH_HOST_KEY_UNPINNED`). Un administrador la registra una vez: la consola web escanea la clave de host de la máquina y el administrador confirma la huella, o bien `rdc machine scan-keys <machine>` la registra desde la CLI. Una clave de host modificada se rechaza hasta que un administrador confirme la nueva.

## Pases de máquina

Las personas y el servicio de comandos llegan a las máquinas con pases de máquina: certificados SSH de unas 8 horas, firmados por una autoridad que tienen los administradores de la organización. Las máquinas confían en la autoridad, no en claves individuales. Un miembro eliminado pierde el acceso a las máquinas cuando caduca su pase, o de inmediato mediante el corte de emergencia.

## Qué puede ejecutarse a través de un proxy

No todos los comandos tienen sentido de forma remota. Cada comando del contrato lleva un indicador `proxyCapable`, y el servicio de comandos lo hace cumplir en el servidor, con independencia de cualquier configuración de políticas:

- Los **comandos del plano de máquina, no interactivos** (deploy, backup, status, logs, etc.) son aptos para proxy.
- Los **comandos del plano de configuración** no lo son: editan la configuración, lo cual, en esta vía, es tarea del navegador (la consola web los dirige a su editor de configuración en su lugar).
- Los **comandos interactivos** (terminales, sesiones de VS Code) no lo son: no hay TTY a través de este canal.
- Los **comandos de transferencia del lado del cliente** (`rdc repo sync`) no lo son: mueven datos entre el sistema de archivos del *cliente* y una máquina, y el ejecutor no tiene los archivos del cliente.

La consola web lee ese mismo flag para decidir si un comando recibe o no un botón Ejecutar, pero el ejecutor rechaza los comandos no aptos sin importar lo que envíe el cliente.

## El ejecutor simulado

En desarrollo, cuando no hay un ejecutor real configurado, el servidor de la cuenta responde él mismo a las solicitudes de comandos con flujos simulados y datos claramente falsos (nombres de recursos con el prefijo `mock-`). Esto permite ejercitar toda la consola, incluidos formularios, streaming y renderizado de resultados, sin necesidad de una máquina ni de un desbloqueo. La ejecución real requiere un ejecutor real.

## Restringir desde dónde se conecta el ejecutor

El bucket `access` de la configuración contiene los rangos de origen IPv4 e IPv6 permitidos para las claves SSH. Los rangos se pueden fijar para toda la configuración, por clave y por máquina, de modo que una máquina acepte una clave solo desde las direcciones desde las que se conecta su ejecutor.

- `rdc config access add <key> --public-key ... --hosted-executor` registra una clave y asocia los dos rangos del ejecutor alojado: `104.28.0.0/16` y `2a09:bac0::/29`. Ambos son rangos de salida de Cloudflare observados, no una lista que Cloudflare publique, por lo que pueden cambiar.
- `rdc machine access set <machine> --key <key>` asigna una clave a una máquina; `--ipv4`, `--ipv6` y `--clear-ranges` ajustan los rangos de esa máquina.
- `rdc machine access push <machine>` escribe las líneas de acceso en la máquina, y `--dry-run` muestra el resultado sin cambiar nada.
- `rdc machine access show <machine>` muestra las líneas de acceso vigentes.

`machine setup` vuelve a aplicar las líneas de acceso, de modo que una máquina reconstruida recupera sus restricciones.

Un push que dejaría fuera la sesión SSH actual, porque su dirección queda fuera de los rangos de la clave en uso, se rechaza con `ACCESS_LOCKOUT` y no se escribe nada. Un push se rechaza con `ACCESS_FILE_CHANGED` cuando el archivo cambió en la máquina entretanto; no se aplicó nada, así que el push se puede reintentar sin riesgo.

## Trabajos, tickets y sondeo

Cada comando del plano de máquina se ejecuta en la máquina como un trabajo: una unidad de systemd que gestiona renet, con su estado y su registro de eventos guardados en un spool en la máquina. Una conexión caída nunca detiene el trabajo, y cualquier cliente puede retomarlo con su identificador.

- **La ventana de conexión.** El ejecutor transmite los eventos de un trabajo durante un máximo de 20 segundos, con una línea de latido cada 10 segundos mientras el flujo está en silencio. Un trabajo que termina dentro de la ventana devuelve su resultado en la misma petición. Uno más largo devuelve un resultado con `state: running` y el identificador del trabajo, tras una línea `job` que lleva la máquina y los trabajos solapados.
- **El sondeo.** Después el cliente pide a `GET /v1/jobs/<id>/poll` los eventos posteriores a la última línea vista, junto con el estado del trabajo, y espacia las peticiones mientras las respuestas lleguen vacías. `POST /v1/jobs/<id>/cancel` cancela el trabajo. Ambas rutas aplican la misma política que el comando que inició el trabajo, y el sondeo que ve primero un estado terminal escribe el evento de auditoría una sola vez.
- **Los tickets.** Cada invocación escribe además un ticket en el directorio de configuración de la CLI (`jobs/<config>.jsonl`). `rdc job wait <id>` espera a un trabajo y termina con su código de salida; `rdc job list`, `status`, `logs`, `cancel` y `gc` gestionan el resto. Ctrl-C durante un seguimiento se desacopla sin cancelar y sale con 130. Un seguimiento cuya conexión no pudo restablecerse sale con 16 y conserva el ticket.
- **Los pasos.** El trabajo que sigue a un trabajo, como registrar un resultado en la configuración o mostrar un listado, es un paso anotado en el ticket y en el spool. Un paso se ejecuta una vez, en el lugar que primero ve terminar el trabajo: el propio comando, `rdc job wait`, el aviso que imprime el comando siguiente o el sondeo del ejecutor. La reclamación se hace en la máquina, así que dos observadores nunca ejecutan el mismo paso.
- **Los solapamientos.** Un inicio que se solapa con un trabajo activo sobre el mismo repositorio o la misma máquina imprime una advertencia con el comando que se conecta al trabajo activo. Cuando la política de solapamiento rechaza el inicio, el comando sale con 15 (`BUSY`), y el rechazo incluye los trabajos solapados en `overlaps`.
- **Los pasos mientras el cliente está ausente.** Un paso de éxito se ejecuta solo cuando el trabajo termina en `succeeded`, y un paso de fallo, como una reversión, solo cuando termina en `failed` o se cancela. Cuando un trabajo termina dentro de la ventana de conexión, el ejecutor mantiene la conexión aunque su cliente se desconecte y ejecuta los pasos, de modo que un comando corto cuyo cliente perdió la respuesta completa igualmente sus pasos. Los pasos solo se ejecutan para un observador cuya configuración coincide con la que inició el trabajo (el ejecutor que mantiene la conexión los ejecuta con esa configuración, así que la condición se cumple); cualquier otra configuración muestra `N steps pending for config <name>`. El aviso que imprime el comando siguiente ejecuta los pasos pendientes durante un máximo de 20 segundos tras la salida de ese comando, y solo en una ejecución de texto interactiva. Con `-o json`, `-q` o MCP no ejecuta nada e imprime `steps pending: rdc job wait <id>` en stderr. Mientras ningún observador haya visto terminar el trabajo, el servicio sigue funcionando, pero los pasos esperan: los nombres DNS, la sincronización de certificados y el listado de URL tras `repo up`, los calendarios de copias de un fork, una migración o una restauración, y el registro de base que hace que el siguiente push sea un delta. `rdc job list` muestra `steps pending` hasta que se ejecutan.
- **Las excepciones.** Los comandos interactivos (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i` y `repo logs -f`), las transferencias del lado del cliente (`repo sync upload`, `download` y `status`, y `backup upload` y `download`), los comandos `job`, `serve`, `vscode serve status` y `stop`, y los comandos que no hacen ninguna llamada a renet, como `cluster kubeconfig` y `machine access push`, no se ejecutan como trabajos. Los tramos locales de OpenTofu de `machine provision` y `deprovision` se ejecutan en el cliente como antes. Cualquier otro comando del plano de máquina es un trabajo.
- **La retención.** Un trabajo de solo lectura terminado se conserva una hora y cualquier otro trabajo terminado, siete días. Un trabajo con un paso que nadie ha reclamado se conserva siete días sea cual sea su clase, y un trabajo en ejecución nunca se elimina. El spool guarda como máximo 2000 trabajos terminados y 256 MiB, y salen primero los más antiguos; los límites omiten un trabajo con un paso sin reclamar hasta que pasen sus siete días. La limpieza se ejecuta al iniciar un trabajo, como mucho una vez por hora. La unidad systemd del trabajo se detiene en la primera lectura de estado o pasada de limpieza que lo ve terminado.

## Relacionado

- [Consola web](/es/docs/web-console), el cliente de navegador construido sobre este modelo
- [Almacenamiento de configuración](/es/docs/config-storage), el almacén cifrado y sus claves
- [Modelo de seguridad](/es/docs/security-model), qué puede ver y qué no puede ver el servicio de comandos
