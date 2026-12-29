---
title: Seguridad y salvaguardas de los agentes de IA
description: >-
  Cómo evita Rediacc que los asistentes de programación con IA filtren
  secretos, sobrescriban credenciales o escalen privilegios: una única decisión
  para todas las superficies, una autorización explícita más un techo de
  política, y un registro de auditoría encadenado por hashes.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: es
sourceHash: "deb45322557afc46"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

Cuando Claude Code, Cursor, Gemini CLI, Copilot CLI o un asistente similar maneja `rdc`, la CLI lo detecta y aplica reglas más estrictas que para una persona ante el teclado. Las salvaguardas se mantienen aunque el agente intente argumentar para saltárselas.

## Qué puede y qué no puede hacer un agente

- **Permitido:** leer la configuración con los secretos ocultos (`config show`, `config field get`), y `config field set` cuando solo cambian campos públicos, o cuando va acompañado del `--current` correcto.
- **Rechazado, con una alternativa para la persona:** cualquier `--reveal` (usa `--digest`), y `term connect <machine>` sin repositorio (haz un fork de un repositorio y conéctate al fork).
- **Rechazado, sin posibilidad de anularlo:** `config edit` en cualquier forma, `config field rotate`, restaurar la copia de seguridad de una configuración y `vault disable`. También cambiar la política, el servidor de cuentas, la vinculación con el almacén de configuración, la dirección de un proveedor de IA, el origen de un módulo de proveedor de nube o la ruta del programa que rdc instala en las máquinas. Estas cosas las hace una persona en una terminal.
- **Rechazado sin autorización:** modificar un repositorio grand (de producción), cambiar quién puede iniciar sesión en una máquina (`config access`, `machine access`) y las operaciones del ciclo de vida de clústeres o datastores.

Todo rechazo se escribe en el [registro de auditoría](/es/docs/ai-agents-safety-audit). Las ediciones de la configuración completa no tienen ruta para agentes, porque la configuración contiene la clave de disco de cada repositorio.

## Cómo se detecta a los agentes

La CLI trata un proceso como agente cuando `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` o `COPILOT_CLI` valen `1`, o `CURSOR_TRACE_ID` está definida, en su propio entorno o, en Linux, en el entorno de cualquier proceso padre, de modo que un agente que borra sus propias variables sigue siendo detectado. La detección no se puede desactivar, y las llamadas MCP remotas cuentan siempre como llamadas de agente.

## Una sola decisión: autorización y techo de política

La CLI, los dos servidores MCP, `rdc --proxy` y la consola web comparten una única decisión, así que rechazan y permiten lo mismo. Un agente actúa solo donde se cumplen ambas condiciones.

1. **El techo de política.** La política de la organización, acotada por la política del equipo, decide qué comandos, máquinas y repositorios puede usar quien llama, y si se permiten en absoluto los cambios en repositorios grand y las operaciones de clúster. Sin un registro de política, los propietarios y administradores pueden actuar y los miembros no. A través del servicio de comandos, un cambio en una aplicación original requiere entonces la passkey de una persona para ese único paso. Ninguna IA conectada hace un cambio así, ni ninguna tarea que se ejecute sin una persona. Solo los propietarios y administradores escriben la política de la organización de una configuración almacenada, un administrador de equipo también puede escribir la política de ese equipo, y un archivo de configuración local puede llevar su propia política, que `rdc` solo permite cambiar a una persona ([Modelo de seguridad](/es/docs/security-model#policy)).
2. **La autorización humana.** Dentro del techo, una persona nombra el repositorio grand o el clúster que el agente puede modificar.
   - **Agentes locales:** exporta `REDIACC_ALLOW_GRAND_REPO` (nombres de repositorios, o `*`) o `REDIACC_ALLOW_CLUSTER_OPS` (nombres de clústeres, o `*`) en la terminal y luego inicia el agente. Una variable que el agente define a mitad de sesión no cuenta.
   - **Agentes remotos:** las autorizaciones forman parte de la concesión ([Servidor MCP remoto](/es/docs/ai-agents-mcp-remote)).

Una autorización nunca amplía el techo. Los forks no necesitan autorización, y un repositorio que la CLI no puede identificar cuenta como grand.

La comprobación es más débil en Windows que en Linux y macOS. Si la CLI no puede verificar una autorización, la rechaza y dice que la verificación no estaba disponible; reinstalar `rdc` lo soluciona.

Un cambio destructivo en un repositorio grand, como `repo delete`, sigue pidiendo confirmación: un cliente MCP muestra un aviso, y en la CLI la persona vuelve a ejecutar el comando con `--confirm-grand <repo>`.

Cada rechazo lleva un código de error estable como `POLICY_DENIED`, `GRAND_REPO_DENIED` o `AGENT_OPT_IN_MISSING`, de modo que un script se bifurca según el código ([salida JSON](/es/docs/ai-agents-json-output)).

## Límites del modelo basado en comportamiento

Las salvaguardas son de comportamiento, no criptográficas. Un agente que se ejecuta con el mismo usuario que el archivo de configuración puede leerlo y modificarlo directamente, incluida su política local. Para una garantía criptográfica, usa el [almacén de configuración cifrado](/es/docs/config-storage), donde el servidor rechaza una escritura cuya precondición `--current` no coincide.

## Lo que Rediacc no aísla

Las salvaguardas protegen los recursos propios de Rediacc, no los servicios de terceros cuyas credenciales están dentro de un repositorio. Un fork copia el disco del original, incluidos los archivos `.env`. Consulta [Secretos, redacción y forks](/es/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Relacionado

- [Secretos y redacción](/es/docs/ai-agents-safety-secrets)
- [Registro de auditoría](/es/docs/ai-agents-safety-audit)
- [Configuración del servidor MCP](/es/docs/ai-agents-mcp)
- [Modelo de seguridad](/es/docs/security-model)
