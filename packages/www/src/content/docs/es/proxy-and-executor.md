---
title: Proxy y ejecutor
description: Cómo se ejecutan los comandos del navegador y de los clientes ligeros a través de un servicio de comandos que demuestra su identidad antes de que se le envíe nada
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: es
sourceHash: "fdd407b762b26c62"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Proxy y ejecutor

Por defecto, `rdc` se ejecuta en la máquina del operador con su configuración y sus claves SSH y se conecta directamente a los servidores. El modelo de proxy lo divide en dos: un cliente ligero y un **servicio de comandos** (el ejecutor) que hace el trabajo. El botón Run de la [consola web](/es/docs/web-console) y la opción `--proxy` de la CLI son clientes ligeros y hablan el mismo protocolo.

## Intención del comando

Un cliente ligero envía el identificador del comando (su ruta en el contrato de la CLI, por ejemplo `repo up`) y sus parámetros. El servicio de comandos resuelve el comando en el mismo contrato y lo ejecuta mediante su propia conexión SSH. La salida se devuelve al cliente en flujo continuo.

El servicio de comandos es la CLI iniciada como servidor con `rdc serve`, en una de dos ubicaciones:

- **`--mode daemon`** se ejecuta en un host que controla la organización y se registra como cualquier CLI (consulta [Registro y sincronización](/es/docs/config-storage-sync)). El SSH nunca sale de la red de la organización, y ningún sistema de Rediacc ve un secreto. Necesita `REDIACC_TOKEN` definido con un token de cuenta que tenga los ámbitos `proxy:exec` y `audit:write`, creado por un propietario o administrador, y escucha en `127.0.0.1` salvo que `--host` indique otra cosa. Una dirección que no sea de loopback se rechaza a menos que se indiquen `--tls-cert` y `--tls-key`; en ese caso el daemon sirve HTTPS, de modo que los tokens de portador nunca viajan en claro por una red.
- **`--mode container`** se ejecuta en un contenedor que Rediacc aloja en cada región, con uno distinto para cada organización. No guarda ninguna clave de configuración. Abre partes de la configuración en su memoria de trabajo mientras trabaja: [qué abre, y durante cuánto tiempo](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Sesiones alojadas

El servicio de comandos alojado nunca recibe la clave de la organización.

1. **Identidad demostrada.** El servicio firma su oferta de sesión, y el navegador o la CLI comprueban la firma con las claves incorporadas en el cliente. Una oferta reescrita no supera la comprobación y no se le envía nada.
2. **Sesión vinculada.** El material enviado para una sesión, una organización y un destino no se abre en otra.
3. **Claves para partes de la configuración.** Para cada comando el cliente envía el comando, su aprobación y las claves de las partes de la configuración que el servicio abre para él. El servicio conserva esas partes hasta que el comando ha terminado. El chat de IA, las ejecuciones programadas y el MCP remoto tienen [sus propias reglas](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Salida sellada.** La salida vuelve cifrada, de modo que el servidor de cuentas y el borde solo transportan texto cifrado.
5. **Límites.** Una sesión termina tras 30 minutos de inactividad, tras 8 horas como máximo, y cuando la configuración se bloquea en el navegador.

Una sesión pertenece a una concesión y a un equipo. Un usuario en dos equipos obtiene dos sesiones con dos configuraciones, y la configuración de un equipo nunca se entrega al otro. Una concesión dura 30 minutos desde su último uso. Cuando el ejecutor ya no reconoce una sesión (`EXECUTOR_SESSION_UNKNOWN`, por ejemplo tras un reinicio), la CLI abre una nueva y repite el comando una vez.

Los comandos peligrosos llevan una aprobación firmada por la clave de aprobación del miembro para exactamente ese comando, y el servicio ejecuta cada aprobación una sola vez. El trabajo desatendido, como las rutinas programadas y las concesiones de agentes, recibe las máquinas y los repositorios aprobados para él, con la clave SSH, los ajustes y la parte de estado de la configuración.

## Cambios de configuración

Un comando que añade un repositorio a la configuración, como `repo create` o `repo fork`, guarda el cambio en el almacén de configuración antes de tocar una máquina. `repo delete` actúa primero en la máquina y modifica la configuración después. Si ese cambio no se puede guardar, la entrada permanece, y un segundo `rdc repo delete` sin `--proxy` la resuelve. El servicio alojado no tiene ninguna clave que permita guardar una configuración. Devuelve el cambio, y el navegador o `rdc` lo comprueba y lo guarda, dentro de lo que el equipo del miembro puede modificar. Un cambio simultáneo desde otro dispositivo se fusiona y se reintenta. Un cambio hecho por MCP remoto espera, sellado, hasta que una persona lo apruebe en el navegador. Cuando no se puede guardar un repositorio nuevo, el comando se detiene antes de cualquier trabajo en máquinas e informa `CONFIG_WRITE_UNAVAILABLE` o `CONFIG_WRITE_FAILED`, de modo que no exista ningún volumen ni fork sin entrada en la configuración. Un tiempo de espera agotado o un flujo interrumpido nunca elimina la entrada de un repositorio cuyo trabajo podría seguir en ejecución. Un comando que modifica datos también falla con `AUDIT_UNAVAILABLE` cuando no se puede entregar su evento de auditoría.

## Qué puede ejecutarse a través de un proxy

Cada comando del contrato lleva una marca `proxyCapable`, y el servicio de comandos la aplica sea cual sea lo que envíe el cliente.

| Tipo de comando | Compatible con proxy |
|---|:---:|
| Plano de máquinas, no interactivo (despliegue, copia de seguridad, estado, registros) | Sí |
| Plano de configuración, marcados en el contrato para uso remoto (como `config show`, `config set`, `machine add`) | Sí |
| Plano de configuración, no marcados (como `config edit`; la consola web los enruta a su editor de configuración) | No |
| Interactivo (terminales, sesiones de VS Code) | No, no hay TTY |
| Transferencias del lado del cliente como `rdc repo sync` | No, el ejecutor no tiene acceso a los archivos del cliente |

La consola web lee la misma marca para decidir si un comando tiene un botón Run.

## Aprobación con passkey mediante `--proxy`

Cuando un comando necesita una passkey, como un cambio en una aplicación original, `rdc --proxy` muestra el enlace de la página de aprobación, un código QR y un código de coincidencia, y espera. La página muestra el mismo código de coincidencia; ambos se comparan antes de confirmar. La aprobación vale exactamente para este comando, que entonces se ejecuta una vez. Un comando que hace una pregunta termina sin cambiar nada. Un sí inicia una nueva ejecución con su propia aprobación. Algunos comandos no se pueden aprobar así y se rechazan, entre ellos los que no nombran un servidor, como los de un clúster o un datastore, y `rdc repo migrate`. A un agente de IA o a un script sin terminal no se le pregunta.

## Máquinas conocidas y acceso

El servicio de comandos rechaza una máquina sin identidad de host registrada (`SSH_HOST_KEY_UNPINNED`). Regístrala una vez con `rdc machine scan-keys <machine>`, o confirma la huella en la consola web. Los pases de máquina, las restricciones de dirección de origen y sus errores están en [Acceso y pases de máquina](/es/docs/proxy-and-executor-access).

## Trabajos

Todo comando del plano de máquinas se ejecuta como un trabajo en la máquina, de modo que una conexión caída nunca detiene el trabajo. Los trabajos cortos devuelven su resultado en la misma petición, y los más largos devuelven un id de trabajo para sondear o esperar. Consulta [Trabajos, tickets y sondeo](/es/docs/proxy-and-executor-jobs).

## Relacionado

- [Consola web](/es/docs/web-console)
- [Almacenamiento de configuración](/es/docs/config-storage)
- [Modelo de seguridad](/es/docs/security-model)
