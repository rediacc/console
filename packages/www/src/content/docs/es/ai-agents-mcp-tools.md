---
title: Referencia de herramientas MCP
description: Todas las herramientas que ofrecen los servidores MCP de Rediacc, con su descripción y si son destructivas, además de conversaciones de ejemplo con agentes.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 35
language: es
sourceHash: "29e1f8d19087e3c9"
sourceCommit: "ffb012586945d893086c052ed863d3c99466c185"
---

Los dos servidores MCP obtienen sus herramientas de un mismo registro. El servidor remoto ofrece todas las herramientas excepto las solo locales, y el servidor local las ofrece todas. Una herramienta destructiva modifica o elimina datos. En un repositorio grand, el servidor local pide antes confirmación a la persona. El servidor remoto pide su aprobación en el portal si esa función está activada y, si no, indica el comando que la persona puede ejecutar. Una concesión de solo lectura oculta por completo las herramientas destructivas.

## Conversaciones de ejemplo

- **Comprobar una máquina.** "¿Cuál es el estado de la máquina de producción?" El agente llama a `machine_status` y obtiene los detalles de conexión, los contenedores, los servicios, los repositorios y el uso de recursos.
- **Desplegar.** "Despliega gitlab en la máquina de staging." El agente llama a `repo_up` con los nombres del repositorio y de la máquina.
- **Seguir un trabajo largo.** "Restaura la copia de seguridad de anoche de nextcloud." El agente llama a `backup_restore`, y después a `job_wait` (hasta 50 segundos por llamada) y a `job_logs` hasta que el trabajo termina.
- **Depurar.** "El repositorio nextcloud va lento." El agente llama a `machine_health`, `machine_containers` y `repo_logs`, y después sugiere una solución.

## Herramientas remotas y locales

<!-- >>> translated-table: mcp-tools -->

| Herramienta | Destructiva | Descripción |
|---|---|---|
| `advisory_check` | no | Ejecuta la sonda de un aviso en cada contenedor en ejecución de los repositorios indicados (en todos los repositorios de la configuración si no se indica ninguno) e imprime un veredicto por contenedor: `exposed`, `vulnerable-unreachable`, `unaffected` o `unknown`. |
| `advisory_list` | no | Lista los avisos seleccionados del feed firmado del servidor de cuentas y de los archivos de feed importados con rdc advisory import. |
| `advisory_show` | no | Muestra un aviso seleccionado: gravedad, la marca KEV, los identificadores de origen, los componentes, la especificación de la sonda y su publicación. |
| `backup_browse` | no | Lista los archivos que contiene un repositorio. |
| `backup_cancel` | no | Cancela una copia de seguridad en curso en una máquina remota. |
| `backup_check` | no | Comprueba que la instantánea más reciente de este repositorio procedente de su máquina se abre con la frase de contraseña, restaurando un archivo. |
| `backup_immutability_show` | no | Muestra la ventana de borrado diferido vigente. |
| `backup_list` | no | Lista los artefactos de copia de seguridad de una máquina. |
| `backup_manifests` | no | Lista los manifiestos de instantáneas de copia de seguridad registrados en el servidor, cada uno con el repositorio y la máquina de los que procede. |
| `backup_reconcile` | sí | Restablece el libro de bytes almacenados de un repositorio a lo que contiene el almacén (nunca elimina datos de copia de seguridad). |
| `backup_repair` | sí | Vuelve a subir, desde la copia de esta máquina, los datos de copia de seguridad que el almacén perdió o conserva dañados. |
| `backup_restore` | sí | Convierte un artefacto de copia de seguridad en un repositorio activo. |
| `backup_retention` | no | Muestra la política de retención de instantáneas que aplica el servidor. |
| `backup_retention_preview` | no | Muestra qué instantáneas eliminaría la próxima limpieza y cuánto espacio liberaría. |
| `backup_run` | no | Ejecuta una copia de seguridad ahora. |
| `backup_snapshot` | no | Sube una instantánea de copia de seguridad: todo la primera vez y, después, solo lo que haya cambiado. |
| `backup_status` | no | Muestra el estado de las copias de seguridad y del temporizador en una máquina remota. |
| `backup_strategy_list` | no | Lista todas las estrategias de copia de seguridad. |
| `backup_strategy_show` | no | Muestra los detalles de una estrategia de copia de seguridad. |
| `backup_toc-key_sync` | sí | Instala en su máquina la clave de listado del repositorio, o reemplaza una distinta. |
| `backup_undelete` | no | Cancela el borrado diferido de una instantánea antes de que surta efecto. |
| `backup_usage` | no | Muestra la cuota de almacenamiento de copias de seguridad, los bytes almacenados y el uso por repositorio. |
| `backup_verify` | no | Verifica el ancla de copia de seguridad de un repositorio frente al almacén de copias de seguridad. |
| `blueprint_list` | no | Lista las apps que se pueden instalar, con lo que hace y necesita cada una. |
| `blueprint_show` | no | Muestra qué necesita una app, qué preguntas hace y el comando que la instala. |
| `cluster_snapshot_list` | no | Lista las instantáneas de grupo del clúster. |
| `cluster_status` | no | Lista todos los clústeres o, con el nombre de un clúster, muestra su configuración completa. |
| `config_access_list` | no | Lista las claves de acceso de la configuración. |
| `config_prune` | sí | Elimina lo que sobra del archivo de configuración local `~/.config/rediacc/<config>.json`. |
| `config_reconcile` | sí | Reconstruye el depósito de estado local a partir de lo que informa la máquina. |
| `config_show` | no | Muestra los detalles de la configuración actual. |
| `datastore_list` | no | Lista los datastores con nombre, dónde están conectados y qué contienen. |
| `datastore_snapshot_list` | no | Lista las instantáneas de un datastore. |
| `datastore_status` | no | Muestra un datastore: su backend, conexión, uso, repositorios e instantáneas. |
| `feedback_list` | no | Lista los informes de comentarios visibles para esta máquina: id, huella corta, estado y fechas. |
| `feedback_report` | no | Crea un informe a partir del último comando fallido (--last), de un comando registrado (`--command <n>`) o solo de un mensaje, muestra exactamente lo que se enviaría y lo envía tras la confirmación. |
| `feedback_show` | no | Muestra un informe de comentarios por su id (o un prefijo único), con su estado, número de apariciones y fechas. |
| `incident_status` | no | Lista los incidentes de la organización o muestra uno con su alcance, ventana, pasos por máquina y los relojes de los plazos de alerta temprana, notificación e informe final. |
| `job_cancel` | sí | Cancela un trabajo desacoplado en ejecución. |
| `job_dismiss` | sí | Abandona tickets de trabajo en local: se descartan sus pasos pendientes y el ticket deja de aparecer. |
| `job_gc` | sí | Elimina los trabajos terminados y sus registros. |
| `job_list` | no | Lista los trabajos desacoplados de una máquina, del más reciente al más antiguo. |
| `job_logs` | no | Reproduce o sigue el registro de eventos de un trabajo desacoplado. |
| `job_status` | no | Muestra el estado de un trabajo desacoplado. |
| `job_wait` | no | Espera hasta 50 s a que termine un trabajo. |
| `legal_credits` | no | Muestra los componentes de terceros incluidos en rdc, con sus versiones, licencias y URL de los archivos de código fuente. |
| `legal_terms` | no | Imprime los enlaces a los documentos legales en el idioma de los textos de consentimiento junto con los enlaces vinculantes en inglés, la versión vigente de las Condiciones del servicio con su suma de comprobación y URL de archivo, la aceptación registrada (del servidor de cuentas con sesión iniciada, de esta configuración en modo anónimo) y la entidad contratante. |
| `machine_access_show` | no | Muestra las claves de acceso vinculadas a una máquina y los rangos que cada una resuelve allí. |
| `machine_add` | no | Registra una máquina existente a la que se pueda llegar por SSH. |
| `machine_containers` | no | Lista los contenedores Docker de una máquina. |
| `machine_converge` | sí | Reinicia, de uno en uno, cada daemon de repositorio que sigue con un diseño de runtime anterior, para que pase al actual. |
| `machine_deprovision` | sí | Destruye una máquina aprovisionada en la nube y la elimina de la configuración. |
| `machine_gpu_list` | no | Lista las GPU detectadas en una máquina, los nombres de dispositivo CDI que definen sus especificaciones y los repositorios a los que se concede cada dispositivo. |
| `machine_health` | no | Comprueba la salud de una máquina para pipelines de CI/CD. |
| `machine_infra_show` | no | Muestra la configuración de infraestructura de una máquina (dominio base, IP públicas, puertos) y los ajustes TLS compartidos (correo del certificado, token DNS de CF). |
| `machine_infra_tls_status` | no | Muestra el inventario de certificados en caché. |
| `machine_list` | no | Lista las máquinas. |
| `machine_provision` | sí | Aprovisiona una máquina nueva en un proveedor de nube con OpenTofu. |
| `machine_prune` | sí | Elimina de una máquina los recursos huérfanos del datastore y las instantáneas obsoletas. |
| `machine_remove` | sí | Elimina una máquina de la configuración. |
| `machine_repos` | no | Lista los repositorios desplegados en una máquina. |
| `machine_restart-services` | sí | Reinicia los servicios de Rediacc de una máquina que aún ejecutan una versión reemplazada, uno por uno, y confirma que cada uno ejecuta la nueva versión antes de seguir con el siguiente. |
| `machine_scan-keys` | sí | Registra en la configuración las claves de host SSH de la máquina, en lugar de las que ya contiene. |
| `machine_services` | no | Lista los servicios gestionados por Rediacc en una máquina (nombre, estado, subestado, número de reinicios, memoria, repositorio resuelto a su nombre con el original en repository_guid). |
| `machine_setup` | sí | Termina la incorporación de una máquina: instala el agente de servidor de Rediacc y la prepara para alojar repositorios. |
| `machine_status` | no | Obtiene los detalles de conexión (IP, usuario, puerto, datastore), la información del sistema, los contenedores (repositorio resuelto a su nombre, original en repository_guid, dominio, autoRoute), los servicios (repositorio resuelto a su nombre), los repositorios (nombre resuelto desde el GUID, original en guid) y el uso de recursos de una máquina. |
| `provider_add` | no | Añade un proveedor de nube. |
| `provider_list` | no | Lista los proveedores de nube configurados para el aprovisionamiento de máquinas. |
| `provider_remove` | sí | Elimina la configuración de un proveedor de nube. |
| `repo_admin_fsck` | no | Valida las referencias de la configuración (ramas/HEAD) frente a los objetos presentes en una máquina e informa de referencias colgantes y commits huérfanos. |
| `repo_cat` | no | Lee en stdout una ventana acotada de un archivo de un repositorio (los diagnósticos van a stderr). |
| `repo_checkout` | sí | Clona al instante un commit inmutable (o la punta de una rama) en un fork de trabajo nuevo y escribible, y apunta HEAD a él. |
| `repo_commit` | no | Congela un fork de trabajo montado en un nuevo commit inmutable (como en git). |
| `repo_create` | sí | Crea un repositorio nuevo. |
| `repo_delete` | sí | Elimina un repositorio: un original se conserva al menos siete días y se puede recuperar; un fork se elimina de inmediato. |
| `repo_deleted_list` | no | Lista los repositorios eliminados que las máquinas aún conservan, con la máquina, el nombre, el GUID, el tamaño y el momento más temprano en que cada uno se elimina definitivamente. |
| `repo_diff` | no | Diff a nivel de archivo al estilo git entre dos repositorios fork. |
| `repo_down` | sí | Detiene los contenedores Docker de un repositorio (ejecuta Rediaccfile down). |
| `repo_exec` | sí | Ejecuta un comando dentro de un contenedor de un repositorio. |
| `repo_flows` | no | Lista los flujos de red registrados para un repositorio en una ventana de tiempo: hora, proceso, destino, bytes salientes y entrantes, y el ASN y el país del destino cuando se conocen. |
| `repo_fork` | sí | Crea un fork casi instantáneo de un repositorio con un GUID NUEVO y su propia red (copia totalmente independiente). |
| `repo_gc` | sí | Recolección de basura por alcanzabilidad: elimina los objetos de commit inmutables de una máquina a los que no llega ninguna rama ni HEAD. |
| `repo_health` | no | Ejecuta las comprobaciones health() del Rediaccfile de un repositorio y termina con 0 (correcto), 1 (aviso) o 2 (error). |
| `repo_list` | no | Lista los repositorios de una máquina. |
| `repo_log` | no | Imprime el historial de commits alcanzable desde el commit actual de un fork de trabajo (o desde una referencia de commit), recorriendo la cadena de padres que registra 'rdc repo commit'. |
| `repo_logs` | no | Muestra los registros de la aplicación de los contenedores de un repositorio. |
| `repo_merge` | sí | Fusiona, de forma segura para el ciclo de vida, un commit o fork de origen en un fork de trabajo de destino. |
| `repo_migrate` | sí | Mueve un repositorio y sus forks a otra máquina con una breve parada; la máquina antigua conserva los discos antiguos al menos siete días. |
| `repo_opens` | no | Lista las aperturas de archivos registradas para un repositorio en una ventana de tiempo: hora, proceso y ruta, con las rutas sensibles marcadas. |
| `repo_own-port` | no | Da a un puerto de una aplicación su propio número en la máquina. |
| `repo_pull` | sí | Descarga un repositorio desde otra máquina. |
| `repo_push` | sí | Envía una copia de seguridad de un repositorio al almacenamiento o directamente a otra máquina. |
| `repo_replicate` | no | Aprovisiona réplicas de lectura de un repositorio. |
| `repo_replicate_remove` | sí | Elimina todos los conjuntos de réplicas de un repositorio: borra sus objetos k8s generados (limitado por etiqueta), descarta sus datastores fork, elimina su instantánea y olvida el estado. |
| `repo_replicate_status` | no | Muestra los conjuntos de réplicas gestionados: réplicas, nodos anfitriones, datastores fork, instantánea y marcas de actualización. |
| `repo_secret_get` | no | Muestra el resumen SHA-256 de un secreto. |
| `repo_secret_list` | no | Lista las claves y los modos de los secretos (nunca valores ni resúmenes). |
| `repo_status` | no | Obtiene el estado de un repositorio (estado de montaje, daemon de Docker en marcha, número de contenedores, uso de disco). |
| `repo_trim` | sí | Recupera espacio del pool del datastore a partir de repositorios montados (en línea, sin tiempo de inactividad). |
| `repo_undelete` | no | Recupera un repositorio eliminado cuyo disco su máquina aún conserva, por su nombre o su GUID, con @machine cuando lo conserva más de una máquina. |
| `repo_up` | sí | Despliega o actualiza un repositorio (ejecuta los pasos up() del Rediaccfile y arranca lo que no esté en marcha). |

<!-- <<< translated-table -->

## Herramientas solo locales

Estas herramientas leen el disco de quien llama, por lo que solo las ofrece `rdc mcp serve`.

<!-- >>> translated-table: mcp-tools-local -->

| Herramienta | Destructiva | Descripción |
|---|---|---|
| `cluster_kubeconfig` | no | Obtiene por SSH el kubeconfig del nodo de control del clúster y lo guarda en caché local (0600) para kubectl. |
| `config_audit_log` | no | Lee el registro de auditoría de las modificaciones hechas mediante esta configuración. |
| `config_audit_verify` | no | Verifica que la cadena de hashes del registro de auditoría no haya sido manipulada. |
| `config_current` | no | Muestra la configuración activa: nombre, archivo, servidor y canal resueltos, estado del token. |
| `config_list` | no | Lista todos los archivos de configuración. |
| `forensics_verify` | no | Recalcula la cadena de hashes de los archivos diarios de auditoría y las cadenas de lotes forenses firmados de un directorio de evidencias (un directorio de exportación de rdc incident) y enumera cada hueco y cada edición. |
| `incident_export` | no | Escribe la ventana del incidente en un directorio: el registro del incidente con sus relojes, la línea de tiempo combinada, los agregados de bytes salientes, el manifiesto en bruto de la cadena y los archivos en bruto que lista, bajo las claves del manifiesto. |
| `server_status` | no | Muestra el estado, el nivel, el certificado y la imagen de un servidor instalado. |
| `version` | no | Imprime la versión de la CLI, la plataforma, el canal de actualización y la licencia activa: el plan con sesión iniciada, "anonymous (FREE per repository)" sin sesión y "unknown (server unreachable)" cuando no se puede contactar con el servidor de cuentas. |

<!-- <<< translated-table -->

## Relacionado

- [Configuración del servidor MCP](/es/docs/ai-agents-mcp)
- [Servidor MCP remoto](/es/docs/ai-agents-mcp-remote)
- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
