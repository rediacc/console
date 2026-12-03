---
title: "Modelo de seguridad: consola, máquinas y navegador"
description: "Cómo protegen los secretos el servicio de comandos, los pases de máquina y el navegador, y qué no puede impedir ningún diseño."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: es
sourceHash: "af1132aef1930d98"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Modelo de seguridad: consola, máquinas y navegador

Esta página cubre lo que protege un comando ejecutado desde la consola web, cómo acceden las personas a las máquinas y qué protege el navegador. El modelo más amplio está en [Modelo de seguridad](/es/docs/security-model).

## El servicio de comandos

El servicio de comandos ejecuta comandos para la [consola web](/es/docs/web-console) ([Proxy y ejecutor](/es/docs/proxy-and-executor)).

- El navegador verifica la clave firmada del servicio, fijada en la aplicación web y en la CLI, antes de sellar nada para él.
- Lo que sella el navegador está vinculado a la sesión, la organización y el destino.
- Las sesiones terminan tras 30 minutos de inactividad y 8 horas como máximo.
- Cada comando y su salida se sellan de extremo a extremo. El servicio recibe solo lo que necesita cada comando, y el trabajo desatendido recibe solo las máquinas y los repositorios aprobados para él.
- Una máquina sin identidad de host registrada se rechaza hasta que un administrador la registra una vez: analizar y después confirmar.

El servicio alojado ve solo lo que necesita un comando, durante minutos. Un servicio autoalojado y la CLI se ejecutan en los propios hosts de la organización, así que ningún sistema de Rediacc ve el secreto.

## Acceso a las máquinas

Las personas acceden a las máquinas con pases de máquina de corta duración: certificados SSH válidos durante unas 8 horas, emitidos bajo una autoridad que tienen los administradores. Un miembro eliminado pierde el acceso a las máquinas cuando caduca el pase, o al instante mediante el corte de emergencia.

## En el navegador

- La clave de la organización permanece dentro de un worker en segundo plano y no se puede exportar.
- Las páginas muestran los secretos enmascarados y revelan un valor cada vez, durante 2 minutos.
- Una política de seguridad de contenido estricta permite scripts solo del propio origen de la aplicación web.

## Lo que ningún diseño puede impedir

- Las herramientas de desarrollo del propio navegador desbloqueado de una persona.
- Un script que se ejecute en la página mientras está desbloqueada.
- Una aplicación web maliciosa servida por un servidor no fiable.
- Las extensiones del navegador con acceso a la página.

## Relacionado

- [Modelo de seguridad](/es/docs/security-model)
- [Consola web](/es/docs/web-console)
- [Proxy y ejecutor](/es/docs/proxy-and-executor)
