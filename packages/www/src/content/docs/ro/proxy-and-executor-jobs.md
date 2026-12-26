---
title: Joburi, tichete și interogare
description: Cum rulează ca joburi comenzile de pe sistem, cum se reconectează clienții și ce se întâmplă cu pașii ulteriori
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: ro
sourceHash: "5d54f2b562339fb8"
---

# Joburi, tichete și interogare

Fiecare comandă care acționează asupra unui sistem rulează pe acel sistem ca job. O conexiune întreruptă nu întrerupe niciodată execuția, iar orice client poate relua jobul după identificator. Pentru modelul de execuție, vedeți [Proxy și executant](/ro/docs/proxy-and-executor).

## Fereastra de atașare

Executantul transmite evenimentele unui job timp de cel mult 20 de secunde, cu un semnal la fiecare 10 secunde cât timp nu apare nimic.

- Un job care se termină în această fereastră returnează rezultatul în aceeași cerere.
- Un job mai lung returnează `state: running` cu identificatorul jobului, după o linie care numește sistemul și eventualele joburi suprapuse.

Clientul interoghează apoi evenimentele de după ultima linie văzută, rărind cererile când răspunsurile sunt goale, și poate anula jobul. Ambele apeluri aplică aceeași politică precum comanda care a pornit jobul.

## Administrarea joburilor din CLI

Fiecare apel scrie un tichet în directorul de configurație al CLI-ului.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` se încheie cu codul de ieșire al jobului. Dacă jobul a reușit, dar un pas ulterior a eșuat sau este încă în așteptare, comanda se încheie cu codul 1. Ctrl-C în timpul urmăririi doar detașează, fără să anuleze.

## Pași ulteriori

Operațiunea care urmează unui job, cum ar fi salvarea unui rezultat în configurație sau afișarea unei liste, este un **pas** înregistrat în tichet și pe sistem. Un pas rulează o singură dată, în locul care vede primul că jobul s-a încheiat: comanda însăși, `rdc job wait`, mesajul afișat de următoarea comandă sau interogarea executantului.

- Un pas de succes rulează numai dacă jobul a reușit. Un pas de eșec, cum ar fi o revenire, rulează numai dacă jobul a eșuat sau a fost anulat.
- Un job care se termină în fereastra de atașare își încheie pașii chiar dacă clientul s-a deconectat.
- Pașii rulează numai pentru configurația care a pornit jobul. Orice altă configurație afișează `N steps pending for config <name>`.
- Mesajul următoarei comenzi rulează pașii în așteptare timp de cel mult 20 de secunde, numai în rulările interactive cu rezultat text. Cu `-o json`, `-q` sau MCP nu rulează nimic și afișează `steps pending: rdc job wait <id>` pe stderr.
- Un pas care rulează după ce comanda lui s-a încheiat nu face nimic dacă lucrul căruia îi era destinat s-a schimbat între timp. Înainte de a șterge ceva definitiv, întreabă o persoană aflată la un terminal; când nicio persoană nu poate răspunde, nu îl șterge și indică comanda care trebuie rulată.
- Cât timp pașii așteaptă, serviciul continuă să ruleze, dar sunt întârziate numele DNS, sincronizarea certificatelor, lista de URL-uri după `repo up`, programările de backup după un fork, o migrare sau o restaurare și înregistrarea de bază pentru următorul push. `rdc job list` afișează `steps pending`.

## Joburi suprapuse

O pornire care se suprapune cu un job activ pe același depozit sau sistem afișează un avertisment cu comanda care se atașează la el. Când politica de suprapunere refuză pornirea, comanda se încheie cu 15 (`BUSY`), iar refuzul enumeră joburile suprapuse.

## Comenzi care nu sunt joburi

Comenzile interactive (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), transferurile făcute de client (`repo sync upload`, `download` și `status`, `backup upload` și `download`), comenzile `job`, `serve`, `cluster kubeconfig` și `machine access push` nu rulează ca joburi. Etapele locale OpenTofu din `machine provision` și `deprovision` rulează pe client. Orice altă comandă care acționează asupra unui sistem este un job.

## Păstrare

| Job | Păstrat |
|---|---|
| Job încheiat care doar citește | 1 oră |
| Orice alt job încheiat | 7 zile |
| Job cu un pas nepreluat | 7 zile |
| Job în execuție | Nu este șters niciodată |

Coada de pe disc păstrează cel mult 2000 de joburi încheiate și 256 MiB; cele mai vechi sunt eliminate primele, iar cele cu pași nepreluați sunt păstrate. Curățarea rulează la pornirea unui job, cel mult o dată pe oră.

## Pagini conexe

- [Proxy și executant](/ro/docs/proxy-and-executor)
- [Consola web](/ro/docs/web-console)
- [Accesul executantului și permisele pentru sisteme](/ro/docs/proxy-and-executor-access)
