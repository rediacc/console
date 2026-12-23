---
title: "CLI-Anwendung"
description: "Vollständige Anleitung zur Verwendung der Rediacc-Befehlszeilenschnittstelle für die Plattformverwaltung"
category: "Reference"
subcategory: commands
order: 2
language: de
generated: true
generatedFrom: packages/cli/src/i18n/locales/de/cli.json
sourceHash: "f6ca82837a35e2fe"
---

<!-- THIS FILE IS AUTO-GENERATED. Do not edit manually. -->
<!-- To regenerate: npm run generate:cli-docs -w @rediacc/www -->

# {{t:cli.docs.pageTitle}}

## {{t:cli.docs.overview.heading}}

{{t:cli.docs.overview.text}}

### {{t:cli.docs.installation.heading}}

{{t:cli.docs.installation.text}}

```bash
# macOS / Linux
curl -fsSL https://www.rediacc.com | sh

# Or use the packaged binary directly
./rdc --help
```

### {{t:cli.docs.globalOptions.heading}}

{{t:cli.docs.globalOptions.intro}}

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} |
|------|-------------|
| `--output` | {{t:cli.options.output}} |
| `--config` | {{t:cli.options.config}} |
| `--lang` | {{t:cli.options.lang}} |
| `--force` | {{t:cli.options.force}} |

---

<a id="cli-local-group-config"></a>
## 1. {{t:cli.docs.sectionTitles.config}}

{{t:cli.commands.config.description}}

{{t:cli.docs.supplements.config.afterDescription}}

<a id="cli-local-config-prune"></a>
### 1.1 prune

{{t:cli.commands.config.prune.description}}

```bash
rdc config prune [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.config.prune.dryRunOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--certs-only` | {{t:cli.commands.config.prune.certsOnlyOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--archives-only` | {{t:cli.commands.config.prune.archivesOnlyOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--refs-only` | {{t:cli.commands.config.prune.refsOnlyOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--purge-archived` | {{t:cli.commands.config.prune.purgeArchivedOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--orphan-repos` | {{t:cli.commands.config.prune.orphanReposOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--gone-machine-repos` | {{t:cli.commands.config.prune.goneMachineReposOption}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-config-prune-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- clean up the config
- remove stale config entries
- prune the config file
- tidy leftovers in the config
- the config has junk in it

**{{t:cli.docs.cardLabels.for}}**

- clean up the config
- remove stale config entries


<a id="cli-local-config-init"></a>
### 1.2 init

{{t:cli.commands.config.init.description}}

{{t:cli.docs.supplements.config.init.afterDescription}}

```bash
rdc config init [name] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--ssh-key <path>` | {{t:cli.options.sshKey}} | {{t:cli.docs.optionLabels.no}} | - |
| `--renet-path <path>` | {{t:cli.options.renetPath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--master-password <password>` | {{t:cli.commands.config.init.optionMasterPassword}} | {{t:cli.docs.optionLabels.no}} | - |
| `--master-password-file <path>` | {{t:cli.commands.config.init.optionMasterPasswordFile}} | {{t:cli.docs.optionLabels.no}} | - |
| `--server <url>` | {{t:cli.options.serverUrl}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-config-list"></a>
### 1.3 list

{{t:cli.commands.config.list.description}}

```bash
rdc config list
```

<a id="cli-local-config-show"></a>
### 1.4 show

{{t:cli.commands.config.show.description}}

```bash
rdc config show [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--reveal` | {{t:cli.commands.config.show.optionReveal}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-config-show-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show the config
- what config is in use
- display the current settings
- print the configuration
- what are the defaults

**{{t:cli.docs.cardLabels.for}}**

- show the config
- what config is in use


<a id="cli-local-config-current"></a>
### 1.5 current

{{t:cli.commands.config.current.description}}

```bash
rdc config current
```

<a id="cli-local-config-delete"></a>
### 1.6 delete

{{t:cli.commands.config.delete.description}}

```bash
rdc config delete <name>
```

<a id="cli-local-config-set"></a>
### 1.7 set

{{t:cli.commands.config.set.description}}

```bash
rdc config set <key> <value>
```
<a id="cli-local-config-set-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- set a default
- change the default team
- set the default region
- choose a default bridge
- configure a default value

**{{t:cli.docs.cardLabels.for}}**

- set a default
- change the default team


<a id="cli-local-config-clear"></a>
### 1.8 clear

{{t:cli.commands.config.clear.description}}

```bash
rdc config clear [key]
```
<a id="cli-local-config-clear-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- reset the defaults
- clear a default value
- forget the default team
- remove all config defaults
- unset a default

**{{t:cli.docs.cardLabels.for}}**

- reset the defaults
- clear a default value


<a id="cli-local-config-recover"></a>
### 1.9 recover

{{t:cli.commands.config.recover.description}}

```bash
rdc config recover [name] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-config-ssh"></a>
### 1.10 ssh

{{t:cli.commands.config.ssh.description}}

<a id="cli-local-config-ssh-set"></a>
#### set

{{t:cli.commands.config.ssh.set.description}}

```bash
rdc config ssh set [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <path>` | {{t:cli.commands.config.ssh.set.optionKey}} | {{t:cli.docs.optionLabels.yes}} | - |


<a id="cli-local-config-ssh-show"></a>
#### show

{{t:cli.commands.config.ssh.show.description}}

```bash
rdc config ssh show
```

<a id="cli-local-config-ssh-remove"></a>
#### remove

{{t:cli.commands.config.ssh.remove.description}}

```bash
rdc config ssh remove
```

<a id="cli-local-config-field"></a>
### 1.11 field

{{t:cli.commands.config.field.description}}

<a id="cli-local-config-field-get"></a>
#### get

{{t:cli.commands.config.field.get.description}}

```bash
rdc config field get [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--pointer <pointer>` | {{t:cli.commands.config.field.get.optionPointer}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--reveal` | {{t:cli.commands.config.field.get.optionReveal}} | {{t:cli.docs.optionLabels.no}} | - |
| `--digest` | {{t:cli.commands.config.field.get.optionDigest}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-config-field-set"></a>
#### set

{{t:cli.commands.config.field.set.description}}

```bash
rdc config field set [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--pointer <pointer>` | {{t:cli.commands.config.field.get.optionPointer}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--new <value>` | {{t:cli.commands.config.field.set.optionNew}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--current <value>` | {{t:cli.commands.config.field.set.optionCurrent}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-config-field-set-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- set a config field
- write a value into the config
- change a config value by pointer
- update one field of the config
- edit the config at a path

**{{t:cli.docs.cardLabels.for}}**

- set a config field
- write a value into the config


<a id="cli-local-config-field-unset"></a>
#### unset

{{t:cli.commands.config.field.unset.description}}

```bash
rdc config field unset [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--pointer <pointer>` | {{t:cli.commands.config.field.get.optionPointer}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--current <value>` | {{t:cli.commands.config.field.unset.optionCurrent}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-config-field-unset-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- delete a config field
- remove a value from the config
- unset a config pointer
- erase one config field
- drop a value at a path

**{{t:cli.docs.cardLabels.for}}**

- delete a config field
- remove a value from the config


<a id="cli-local-config-field-rotate"></a>
#### rotate

{{t:cli.commands.config.field.rotate.description}}

```bash
rdc config field rotate [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--pointer <pointer>` | {{t:cli.commands.config.field.rotate.optionPointer}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--new <value>` | {{t:cli.commands.config.field.rotate.optionNew}} | {{t:cli.docs.optionLabels.yes}} | - |


<a id="cli-local-config-field-list"></a>
#### list

{{t:cli.commands.config.field.list.description}}

```bash
rdc config field list [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--sensitive` | {{t:cli.commands.config.field.list.optionSensitive}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-config-field-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- which config fields are sensitive
- list field policies
- show the encrypted fields
- what are the sensitivity pointers
- which values get encrypted

**{{t:cli.docs.cardLabels.for}}**

- which config fields are sensitive
- list field policies


<a id="cli-local-config-edit"></a>
### 1.12 edit

{{t:cli.commands.config.edit.description}}

```bash
rdc config edit [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--reveal` | {{t:cli.commands.config.field.get.optionReveal}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dump` | {{t:cli.commands.config.edit.optionDump}} | {{t:cli.docs.optionLabels.no}} | - |
| `--redacted` | {{t:cli.commands.config.edit.optionRedacted}} | {{t:cli.docs.optionLabels.no}} | - |
| `--apply <file>` | {{t:cli.commands.config.edit.optionApply}} | {{t:cli.docs.optionLabels.no}} | - |
| `--current-secrets <file>` | {{t:cli.commands.config.edit.optionCurrentSecrets}} | {{t:cli.docs.optionLabels.no}} | - |
| `--editor <cmd>` | {{t:cli.commands.config.edit.optionEditor}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-config-audit"></a>
### 1.13 audit

{{t:cli.commands.config.audit.description}}

<a id="cli-local-config-audit-log"></a>
#### log

{{t:cli.commands.config.audit.log.description}}

```bash
rdc config audit log [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--since <spec>` | {{t:cli.commands.config.audit.log.optionSince}} | {{t:cli.docs.optionLabels.no}} | - |
| `--path <glob>` | {{t:cli.commands.config.audit.log.optionPath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--actor <kind>` | {{t:cli.commands.config.audit.log.optionActor}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-config-audit-tail"></a>
#### tail

{{t:cli.commands.config.audit.tail.description}}

```bash
rdc config audit tail
```

<a id="cli-local-config-audit-verify"></a>
#### verify

{{t:cli.commands.config.audit.verify.description}}

```bash
rdc config audit verify
```

<a id="cli-local-config-reconcile"></a>
### 1.14 reconcile

{{t:cli.commands.config.reconcile.description}}

```bash
rdc config reconcile [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--machine <m...>` | {{t:cli.commands.config.reconcile.optionMachine}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cli.docs.optionLabels.no}} | - |
| `--accept-observed` | {{t:cli.commands.config.reconcile.optionAcceptObserved}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-config-reconcile-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- rebuild config state from the machines
- reconcile the config with reality
- the config disagrees with the machine
- resync runtime state
- fix drift between config and machines

**{{t:cli.docs.cardLabels.for}}**

- rebuild config state from the machines
- reconcile the config with reality


<a id="cli-local-config-access"></a>
### 1.15 access

{{t:cli.commands.config.access.description}}

<a id="cli-local-config-access-add"></a>
#### add

{{t:cli.commands.config.access.add.description}}

```bash
rdc config access add <key> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--public-key <key>` | {{t:cli.commands.config.access.add.optionPublicKey}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--hosted-executor` | {{t:cli.commands.config.access.optionHostedExecutor}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ipv4 <cidrs>` | {{t:cli.commands.config.access.optionIpv4}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ipv6 <cidrs>` | {{t:cli.commands.config.access.optionIpv6}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-restrict` | {{t:cli.commands.config.access.add.optionNoRestrict}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-config-access-remove"></a>
#### remove

{{t:cli.commands.config.access.remove.description}}

```bash
rdc config access remove <key>
```

<a id="cli-local-config-access-ranges"></a>
#### ranges

{{t:cli.commands.config.access.ranges.description}}

```bash
rdc config access ranges [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--hosted-executor` | {{t:cli.commands.config.access.optionHostedExecutor}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ipv4 <cidrs>` | {{t:cli.commands.config.access.optionIpv4}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ipv6 <cidrs>` | {{t:cli.commands.config.access.optionIpv6}} | {{t:cli.docs.optionLabels.no}} | - |
| `--clear` | {{t:cli.commands.config.access.ranges.optionClear}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-config-access-list"></a>
#### list

{{t:cli.commands.config.access.list.description}}

```bash
rdc config access list
```
<a id="cli-local-config-access-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- list access keys
- which access keys exist
- show config access keys
- who has access to this config
- show the keys on the config

**{{t:cli.docs.cardLabels.for}}**

- list access keys
- which access keys exist


<a id="cli-local-config-import-machine"></a>
### 1.16 import-machine

{{t:cli.commands.config.importMachine.description}}

```bash
rdc config import-machine <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--from <config>` | {{t:cli.commands.config.importMachine.optionFrom}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--dry-run` | {{t:cli.commands.config.importMachine.optionDryRun}} | {{t:cli.docs.optionLabels.no}} | - |
| `--strategy-from-source` | {{t:cli.commands.config.importMachine.optionStrategyFromSource}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-config-seal"></a>
### 1.17 seal

{{t:cli.commands.config.seal.description}}

<a id="cli-local-config-seal-status"></a>
#### status

{{t:cli.commands.config.seal.status.descriptionShort}}

```bash
rdc config seal status [name]
```

<a id="cli-local-config-seal-on"></a>
#### on

{{t:cli.commands.config.seal.on.descriptionShort}}

```bash
rdc config seal on [name]
```

<a id="cli-local-config-seal-off"></a>
#### off

{{t:cli.commands.config.seal.off.descriptionShort}}

```bash
rdc config seal off [name]
```

<a id="cli-local-config-master-password"></a>
### 1.18 master-password

{{t:cli.commands.config.masterPassword.description}}

<a id="cli-local-config-master-password-set"></a>
#### set

{{t:cli.commands.config.masterPassword.set.descriptionShort}}

```bash
rdc config master-password set [name] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--password-file <path>` | {{t:cli.commands.config.masterPassword.optionPasswordFile}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-config-master-password-change"></a>
#### change

{{t:cli.commands.config.masterPassword.change.descriptionShort}}

```bash
rdc config master-password change [name] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--password-file <path>` | {{t:cli.commands.config.masterPassword.optionPasswordFile}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-config-master-password-remove"></a>
#### remove

{{t:cli.commands.config.masterPassword.remove.descriptionShort}}

```bash
rdc config master-password remove [name] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-datastore"></a>
## 2. {{t:cli.docs.sectionTitles.datastore}}

{{t:cli.commands.datastore.description}}

<a id="cli-local-datastore-resize"></a>
### 2.1 resize

{{t:cli.commands.datastore.resize.description}}

```bash
rdc datastore resize <datastore> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--size <size>` | {{t:cli.commands.datastore.resize.sizeOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-datastore-resize-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- resize a datastore
- make a datastore bigger
- shrink a datastore
- grow the datastore
- change datastore size

**{{t:cli.docs.cardLabels.for}}**

- resize a datastore
- make a datastore bigger


<a id="cli-local-datastore-fork"></a>
### 2.2 fork

{{t:cli.commands.datastore.fork.description}}

```bash
rdc datastore fork <datastore> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--tag <tag>` | {{t:cli.commands.datastore.fork.tagOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--attach-to <machine>` | {{t:cli.commands.datastore.fork.attachToOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--writes <disposition>` | {{t:cli.commands.datastore.fork.writesOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cow-size <size>` | {{t:cli.commands.datastore.fork.cowSizeOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-datastore-fork-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- fork a datastore
- copy a datastore quickly
- clone a datastore
- make a test copy of a datastore
- snapshot copy of a datastore

**{{t:cli.docs.cardLabels.for}}**

- fork a datastore
- copy a datastore quickly


<a id="cli-local-datastore-status"></a>
### 2.3 status

{{t:cli.commands.datastore.status.description}}

```bash
rdc datastore status <datastore> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-datastore-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- datastore status
- show one datastore
- how is the datastore
- is the datastore attached
- details of a datastore

**{{t:cli.docs.cardLabels.for}}**

- datastore status
- show one datastore


<a id="cli-local-datastore-create"></a>
### 2.4 create

{{t:cli.commands.datastore.create.description}}

```bash
rdc datastore create <datastore> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.datastore.create.machineOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--size <size>` | {{t:cli.commands.datastore.create.sizeOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--backend <type>` | {{t:cli.commands.datastore.create.backendOption}} | {{t:cli.docs.optionLabels.no}} | `local` |
| `--pool <name>` | {{t:cli.commands.datastore.create.poolOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--image <name>` | {{t:cli.commands.datastore.create.imageOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cluster <name>` | {{t:cli.commands.datastore.create.clusterOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-datastore-create-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- create a datastore
- make a new datastore
- add a named datastore to a machine
- a datastore for shared data is needed
- provision a datastore

**{{t:cli.docs.cardLabels.for}}**

- create a datastore
- make a new datastore


<a id="cli-local-datastore-list"></a>
### 2.5 list

{{t:cli.commands.datastore.list.description}}

```bash
rdc datastore list [place]
```
<a id="cli-local-datastore-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- what datastores exist
- list datastores
- show the datastores
- which datastores exist
- datastores on a machine

**{{t:cli.docs.cardLabels.for}}**

- what datastores exist
- list datastores


<a id="cli-local-datastore-attach"></a>
### 2.6 attach

{{t:cli.commands.datastore.attach.description}}

```bash
rdc datastore attach <datastore> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <machine>` | {{t:cli.commands.datastore.attach.toOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--writes <disposition>` | {{t:cli.commands.datastore.attach.writesOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cow-size <size>` | {{t:cli.commands.datastore.fork.cowSizeOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-auto` | {{t:cli.commands.datastore.attach.noAutoOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.datastore.attach.forceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-datastore-attach-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- attach a datastore
- connect a datastore to a machine
- mount a datastore on a server
- use this datastore on that machine
- plug a datastore into a machine

**{{t:cli.docs.cardLabels.for}}**

- attach a datastore
- connect a datastore to a machine


<a id="cli-local-datastore-detach"></a>
### 2.7 detach

{{t:cli.commands.datastore.detach.description}}

```bash
rdc datastore detach <datastore> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--discard` | {{t:cli.commands.datastore.detach.discardOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-datastore-detach-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- detach a datastore
- disconnect a datastore
- unmount a datastore from a machine
- stop using a datastore on this machine
- release a datastore

**{{t:cli.docs.cardLabels.for}}**

- detach a datastore
- disconnect a datastore


<a id="cli-local-datastore-snapshot"></a>
### 2.8 snapshot

{{t:cli.commands.datastore.snapshot.description}}

<a id="cli-local-datastore-snapshot-create"></a>
#### create

{{t:cli.commands.datastore.snapshot.create.description}}

```bash
rdc datastore snapshot create <datastore> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--snapshot <label>` | {{t:cli.commands.cluster.snapshot.create.labelOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-datastore-snapshot-create-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- snapshot a datastore
- take a datastore snapshot
- save the datastore state
- checkpoint a datastore
- back up a datastore point in time

**{{t:cli.docs.cardLabels.for}}**

- snapshot a datastore
- take a datastore snapshot


<a id="cli-local-datastore-snapshot-list"></a>
#### list

{{t:cli.commands.datastore.snapshot.list.description}}

```bash
rdc datastore snapshot list <datastore> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-datastore-snapshot-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- list datastore snapshots
- what snapshots does the datastore have
- show datastore snapshot history
- which datastore checkpoints exist
- datastore snapshots

**{{t:cli.docs.cardLabels.for}}**

- list datastore snapshots
- what snapshots does the datastore have


<a id="cli-local-datastore-delete"></a>
### 2.9 delete

{{t:cli.commands.datastore.delete.description}}

```bash
rdc datastore delete <datastore> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.datastore.delete.forceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-datastore-delete-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- delete a datastore
- destroy a datastore and its data
- remove the datastore for good
- wipe a datastore
- this datastore is no longer needed

**{{t:cli.docs.cardLabels.for}}**

- delete a datastore
- destroy a datastore and its data


---

<a id="cli-local-group-machine"></a>
## 3. {{t:cli.docs.sectionTitles.machine}}

{{t:cli.commands.machine.description}}

<a id="cli-local-machine-list"></a>
### 3.1 list

{{t:cli.commands.machine.list.description}}

```bash
rdc machine list [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--search <text>` | {{t:cli.options.searchInField}} | {{t:cli.docs.optionLabels.no}} | - |
| `--sort <field>` | {{t:cli.options.sortByField}} | {{t:cli.docs.optionLabels.no}} | - |
| `--desc` | {{t:cli.options.sortDesc}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- list machines
- what machines exist
- show the servers
- which machines are configured
- list hosts

**{{t:cli.docs.cardLabels.for}}**

- list machines
- what machines exist


<a id="cli-local-machine-health"></a>
### 3.2 health

{{t:cli.commands.machine.health.description}}

{{t:cli.docs.supplements.machine.health.afterDescription}}

```bash
rdc machine health <name>
```
<a id="cli-local-machine-health-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- is the machine healthy
- check machine health
- health check for a pipeline
- run the machine health check
- is this server ok

**{{t:cli.docs.cardLabels.for}}**

- is the machine healthy
- check machine health


<a id="cli-local-machine-repair"></a>
### 3.3 repair

{{t:cli.commands.machine.repair.description}}

```bash
rdc machine repair <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.machine.repair.optionDryRun}} | {{t:cli.docs.optionLabels.no}} | - |
| `--code <code>` | {{t:cli.commands.machine.repair.optionCode}} | {{t:cli.docs.optionLabels.no}} | - |
| `--with-backup` | {{t:cli.commands.machine.repair.optionWithBackup}} | {{t:cli.docs.optionLabels.no}} | - |
| `--window-override` | {{t:cli.commands.machine.repair.optionWindowOverride}} | {{t:cli.docs.optionLabels.no}} | - |
| `--set-window <window>` | {{t:cli.commands.machine.repair.optionSetWindow}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-repair-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- repair a machine
- fix machine health problems
- auto fix the server
- apply safe repairs
- the health check failed, fix it

**{{t:cli.docs.cardLabels.for}}**

- repair a machine
- fix machine health problems


<a id="cli-local-machine-provision"></a>
### 3.4 provision

{{t:cli.commands.machine.provision.description}}

```bash
rdc machine provision <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--provider <name>` | {{t:cli.commands.machine.provision.optionProvider}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--region <region>` | {{t:cli.commands.machine.provision.optionRegion}} | {{t:cli.docs.optionLabels.no}} | - |
| `--type <type>` | {{t:cli.commands.machine.provision.optionType}} | {{t:cli.docs.optionLabels.no}} | - |
| `--image <image>` | {{t:cli.commands.machine.provision.optionImage}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ssh-user <user>` | {{t:cli.commands.machine.provision.optionSshUser}} | {{t:cli.docs.optionLabels.no}} | - |
| `--base-domain <domain>` | {{t:cli.commands.machine.provision.optionBaseDomain}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-infra` | {{t:cli.commands.machine.provision.optionNoInfra}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-provision-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- provision a machine
- create a cloud server
- spin up a new VM
- get a new machine from the provider
- launch a cloud machine

**{{t:cli.docs.cardLabels.for}}**

- provision a machine
- create a cloud server


<a id="cli-local-machine-deprovision"></a>
### 3.5 deprovision

{{t:cli.commands.machine.deprovision.description}}

```bash
rdc machine deprovision <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |
| `--archive-repos` | {{t:cli.commands.machine.deprovision.optionArchiveRepos}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-deprovision-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- destroy a cloud machine
- deprovision a server
- delete the cloud VM
- tear down a provisioned machine
- shut down and delete a cloud host

**{{t:cli.docs.cardLabels.for}}**

- destroy a cloud machine
- deprovision a server


<a id="cli-local-machine-prune"></a>
### 3.6 prune

{{t:cli.commands.machine.prune.description}}

```bash
rdc machine prune <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.machine.prune.dryRunOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--orphaned-repos` | {{t:cli.commands.machine.prune.orphanedReposOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--prune-unknown` | {{t:cli.commands.machine.prune.pruneUnknownOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force-delete-mounted` | {{t:cli.commands.machine.prune.forceDeleteMountedOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.options.force}} | {{t:cli.docs.optionLabels.no}} | - |
| `--grace-days <days>` | {{t:cli.options.graceDays}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-prune-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- prune a machine
- clean orphaned resources
- remove stale snapshots on a machine
- free space on a server
- garbage collect a machine

**{{t:cli.docs.cardLabels.for}}**

- prune a machine
- clean orphaned resources


<a id="cli-local-machine-converge"></a>
### 3.7 converge

{{t:cli.commands.machine.converge.description}}

```bash
rdc machine converge <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.machine.converge.dryRunOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--json` | {{t:cli.commands.machine.converge.jsonOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--include-unknown` | {{t:cli.commands.machine.converge.includeUnknownOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--policy <policy>` | {{t:cli.commands.machine.converge.policyOption}} | {{t:cli.docs.optionLabels.no}} | `epoch` |
| `--continue-on-error` | {{t:cli.commands.machine.converge.continueOnErrorOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-converge-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- converge a machine
- update stale repository daemons
- move daemons to the new runtime layout
- fix old daemons on a machine
- bring a machine up to the current layout

**{{t:cli.docs.cardLabels.for}}**

- converge a machine
- update stale repository daemons


<a id="cli-local-machine-add"></a>
### 3.8 add

{{t:cli.commands.machine.add.description}}

```bash
rdc machine add <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--ip <address>` | {{t:cli.options.machineIp}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--user <username>` | {{t:cli.options.sshUser}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--port <port>` | {{t:cli.options.sshPort}} | {{t:cli.docs.optionLabels.no}} | `22` |

<a id="cli-local-machine-add-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- add a machine
- register a server
- add a server to the config
- connect a new machine
- include a host in the config

**{{t:cli.docs.cardLabels.for}}**

- add a machine
- register a server


<a id="cli-local-machine-infra"></a>
### 3.9 infra

{{t:cli.commands.machine.infra.description}}

<a id="cli-local-machine-infra-push"></a>
#### push

{{t:cli.commands.machine.infra.push.description}}

```bash
rdc machine infra push <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-infra-push-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- push the infra config
- apply infrastructure settings to a machine
- deploy the infra config
- send infra settings to the server
- sync infrastructure to a machine

**{{t:cli.docs.cardLabels.for}}**

- push the infra config
- apply infrastructure settings to a machine


<a id="cli-local-machine-infra-set"></a>
#### set

{{t:cli.commands.machine.infra.set.description}}

```bash
rdc machine infra set <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--public-ipv4 <ip>` | {{t:cli.commands.machine.infra.set.optionPublicIPv4}} | {{t:cli.docs.optionLabels.no}} | - |
| `--public-ipv6 <ip>` | {{t:cli.commands.machine.infra.set.optionPublicIPv6}} | {{t:cli.docs.optionLabels.no}} | - |
| `--base-domain <domain>` | {{t:cli.commands.machine.infra.set.optionBaseDomain}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cert-email <email>` | {{t:cli.commands.machine.infra.set.optionCertEmail}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cf-dns-token <token>` | {{t:cli.commands.machine.infra.set.optionCfDnsToken}} | {{t:cli.docs.optionLabels.no}} | - |
| `--tcp-ports <ports>` | {{t:cli.commands.machine.infra.set.optionTcpPorts}} | {{t:cli.docs.optionLabels.no}} | - |
| `--udp-ports <ports>` | {{t:cli.commands.machine.infra.set.optionUdpPorts}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-infra-set-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- set the infra config
- change infrastructure settings
- configure machine infrastructure
- set the public domain for a machine
- edit machine infra

**{{t:cli.docs.cardLabels.for}}**

- set the infra config
- change infrastructure settings


<a id="cli-local-machine-infra-show"></a>
#### show

{{t:cli.commands.machine.infra.show.description}}

```bash
rdc machine infra show <machine>
```
<a id="cli-local-machine-infra-show-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show infra config
- what infrastructure is configured
- display machine infra settings
- how is the machine infrastructure set
- read the infra config

**{{t:cli.docs.cardLabels.for}}**

- show infra config
- what infrastructure is configured


#### tls

{{t:cli.commands.machine.infra.tls.description}}

<a id="cli-local-machine-infra-tls-clear"></a>
**clear:**

{{t:cli.commands.machine.infra.tls.clear.description}}

```bash
rdc machine infra tls clear
```
<a id="cli-local-machine-infra-tls-clear-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- clear the certificate cache
- delete cached certificates
- remove cached TLS certs
- reset the certificate cache
- wipe TLS cache

**{{t:cli.docs.cardLabels.for}}**

- clear the certificate cache
- delete cached certificates


<a id="cli-local-machine-infra-tls-pull"></a>
**pull:**

{{t:cli.commands.machine.infra.tls.pull.description}}

```bash
rdc machine infra tls pull <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--no-prune` | {{t:cli.commands.machine.infra.tls.pull.optionNoPrune}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-machine-infra-tls-push"></a>
**push:**

{{t:cli.commands.machine.infra.tls.push.description}}

```bash
rdc machine infra tls push <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-infra-tls-push-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- push the certificates
- upload TLS certificates to a machine
- deploy cached certificates
- send the certs to the server
- install cached TLS certs

**{{t:cli.docs.cardLabels.for}}**

- push the certificates
- upload TLS certificates to a machine


<a id="cli-local-machine-infra-tls-status"></a>
**status:**

{{t:cli.commands.machine.infra.tls.status.description}}

```bash
rdc machine infra tls status
```
<a id="cli-local-machine-infra-tls-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show cached certificates
- what certificates are cached
- TLS certificate status
- list cached TLS certs
- are the certificates cached

**{{t:cli.docs.cardLabels.for}}**

- show cached certificates
- what certificates are cached


<a id="cli-local-machine-remove"></a>
### 3.10 remove

{{t:cli.commands.machine.remove.description}}

```bash
rdc machine remove <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.machine.remove.forceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--archive-repos` | {{t:cli.commands.machine.deprovision.optionArchiveRepos}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-remove-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- remove a machine
- delete a server from the config
- forget a machine
- unregister a host
- drop a machine

**{{t:cli.docs.cardLabels.for}}**

- remove a machine
- delete a server from the config


<a id="cli-local-machine-restart-services"></a>
### 3.11 restart-services

{{t:cli.commands.machine.restartServices.description}}

```bash
rdc machine restart-services <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--include-docker` | {{t:cli.commands.machine.restartServices.includeDockerOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.machine.restartServices.repoOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--json` | {{t:cli.commands.machine.restartServices.jsonOption}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-restart-services-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- restart machine services
- restart the Rediacc services
- reload services after an update
- restart daemons on a machine
- pick up the new agent version

**{{t:cli.docs.cardLabels.for}}**

- restart machine services
- restart the Rediacc services


<a id="cli-local-machine-scan-keys"></a>
### 3.12 scan-keys

{{t:cli.commands.machine.scanKeys.description}}

```bash
rdc machine scan-keys [name] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-scan-keys-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- scan ssh host keys
- refresh host keys
- trust the machine host key
- ssh host key changed, rescan
- collect host keys

**{{t:cli.docs.cardLabels.for}}**

- scan ssh host keys
- refresh host keys


<a id="cli-local-machine-setup"></a>
### 3.13 setup

{{t:cli.commands.machine.setup.description}}

```bash
rdc machine setup <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--datastore-path <path>` | {{t:cli.commands.machine.setup.datastoreOption}} | {{t:cli.docs.optionLabels.no}} | `/mnt/rediacc` |
| `--datastore-size <size>` | {{t:cli.commands.machine.setup.datastoreSizeOption}} | {{t:cli.docs.optionLabels.no}} | `95%` |
| `--no-converge` | {{t:cli.commands.machine.setup.noConvergeOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--offline` | {{t:cli.commands.machine.setup.offlineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-setup-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- set up a machine
- prepare a server for repositories
- install the Rediacc agent on a machine
- initialize a new host
- bootstrap a machine

**{{t:cli.docs.cardLabels.for}}**

- set up a machine
- prepare a server for repositories


<a id="cli-local-machine-status"></a>
### 3.14 status

{{t:cli.commands.machine.status.description}}

```bash
rdc machine status [name] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--system` | {{t:cli.options.querySystem}} | {{t:cli.docs.optionLabels.no}} | - |
| `--repositories` | {{t:cli.options.queryRepositories}} | {{t:cli.docs.optionLabels.no}} | - |
| `--containers` | {{t:cli.options.queryContainers}} | {{t:cli.docs.optionLabels.no}} | - |
| `--services` | {{t:cli.options.queryServices}} | {{t:cli.docs.optionLabels.no}} | - |
| `--network` | {{t:cli.options.queryNetwork}} | {{t:cli.docs.optionLabels.no}} | - |
| `--block-devices` | {{t:cli.options.queryBlockDevices}} | {{t:cli.docs.optionLabels.no}} | - |
| `--licenses` | {{t:cli.options.queryLicenses}} | {{t:cli.docs.optionLabels.no}} | - |
| `--storage-health` | {{t:cli.options.queryStorageHealth}} | {{t:cli.docs.optionLabels.no}} | - |
| `--datastores` | {{t:cli.options.queryDatastores}} | {{t:cli.docs.optionLabels.no}} | - |
| `--health-check` | {{t:cli.commands.machine.status.healthCheck}} | {{t:cli.docs.optionLabels.no}} | - |
| `--stability-check` | {{t:cli.commands.machine.status.stabilityCheck}} | {{t:cli.docs.optionLabels.no}} | - |
| `--search <text>` | {{t:cli.options.searchRepos}} | {{t:cli.docs.optionLabels.no}} | - |
| `--sync-certs` | {{t:cli.options.querySyncCerts}} | {{t:cli.docs.optionLabels.no}} | - |
| `--strict` | {{t:cli.options.queryStrict}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- machine status
- how is the machine
- show server state
- is the machine up
- resources on a machine

**{{t:cli.docs.cardLabels.for}}**

- machine status
- how is the machine


<a id="cli-local-machine-gpu"></a>
### 3.15 gpu

{{t:cli.commands.machine.gpu.description}}

<a id="cli-local-machine-gpu-list"></a>
#### list

{{t:cli.commands.machine.gpu.list.description}}

```bash
rdc machine gpu list <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-gpu-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- list gpus
- which gpus does the machine have
- show CDI devices
- gpu grants on a machine
- what graphics devices are available

**{{t:cli.docs.cardLabels.for}}**

- list gpus
- which gpus does the machine have


<a id="cli-local-machine-access"></a>
### 3.16 access

{{t:cli.commands.machine.access.description}}

<a id="cli-local-machine-access-set"></a>
#### set

{{t:cli.commands.machine.access.set.description}}

```bash
rdc machine access set <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <key>` | {{t:cli.commands.machine.access.optionKey}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--ipv4 <cidrs>` | {{t:cli.commands.config.access.optionIpv4}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ipv6 <cidrs>` | {{t:cli.commands.config.access.optionIpv6}} | {{t:cli.docs.optionLabels.no}} | - |
| `--clear-ranges` | {{t:cli.commands.machine.access.set.optionClearRanges}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-machine-access-set-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- bind an access key to a machine
- give a key access to a machine
- attach a key to a server
- allow this key on a machine
- set machine access

**{{t:cli.docs.cardLabels.for}}**

- bind an access key to a machine
- give a key access to a machine


<a id="cli-local-machine-access-remove"></a>
#### remove

{{t:cli.commands.machine.access.remove.description}}

```bash
rdc machine access remove <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <key>` | {{t:cli.commands.machine.access.optionKey}} | {{t:cli.docs.optionLabels.yes}} | - |

<a id="cli-local-machine-access-remove-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- remove an access key from a machine
- unbind a key
- revoke a key on a machine
- take a key off a server
- stop this key reaching the machine

**{{t:cli.docs.cardLabels.for}}**

- remove an access key from a machine
- unbind a key


<a id="cli-local-machine-access-show"></a>
#### show

{{t:cli.commands.machine.access.show.description}}

```bash
rdc machine access show <machine>
```
<a id="cli-local-machine-access-show-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- which keys access this machine
- show machine access
- who can reach this server
- list keys bound to a machine
- what ranges does a key resolve to

**{{t:cli.docs.cardLabels.for}}**

- which keys access this machine
- show machine access


<a id="cli-local-machine-access-push"></a>
#### push

{{t:cli.commands.machine.access.push.description}}

```bash
rdc machine access push <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.machine.access.push.optionDryRun}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-machine-enrol"></a>
### 3.17 enrol

{{t:cli.commands.machine.enrol.description}}

```bash
rdc machine enrol <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--password-env <var>` | {{t:cli.commands.machine.enrol.optionPasswordEnv}} | {{t:cli.docs.optionLabels.no}} | - |
| `--user <user>` | {{t:cli.commands.machine.enrol.optionUser}} | {{t:cli.docs.optionLabels.no}} | `root` |
| `--role <role>` | {{t:cli.commands.machine.enrol.optionRole}} | {{t:cli.docs.optionLabels.no}} | `admin` |
| `--notice-file <path>` | {{t:cli.commands.machine.enrol.optionNoticeFile}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-cluster"></a>
## 4. {{t:cli.docs.sectionTitles.cluster}}

{{t:cli.commands.cluster.description}}

<a id="cli-local-cluster-create"></a>
### 4.1 create

{{t:cli.commands.cluster.create.description}}

```bash
rdc cluster create <cluster> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--provider <provider>` | {{t:cli.commands.cluster.create.providerOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--pool <spec...>` | {{t:cli.commands.cluster.create.poolOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--declare-only` | {{t:cli.commands.cluster.create.declareOnlyOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--network-cidr <cidr>` | {{t:cli.commands.cluster.create.cidrOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--network-primitive <primitive>` | {{t:cli.commands.cluster.create.primitiveOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--control-node <machine>` | {{t:cli.commands.cluster.create.controlNodeOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--net-name <name>` | {{t:cli.commands.cluster.create.netNameOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--net-base <prefix>` | {{t:cli.commands.cluster.create.netBaseOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--net-offset <n>` | {{t:cli.commands.cluster.create.netOffsetOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--control-id <n>` | {{t:cli.commands.cluster.create.controlIdOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--docker-registry <endpoint>` | {{t:cli.commands.cluster.create.dockerRegistryOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ssh-user <user>` | {{t:cli.commands.cluster.create.sshUserOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--base-domain <domain>` | {{t:cli.commands.cluster.create.baseDomainOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--control-ds-size <size>` | {{t:cli.commands.cluster.create.controlDsSizeOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--control-ds-backend <backend>` | {{t:cli.commands.cluster.create.controlDsBackendOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--control-ds-pool <pool>` | {{t:cli.commands.cluster.create.controlDsPoolOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--embedded-registry` | {{t:cli.commands.cluster.create.embeddedRegistryOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-cluster-create-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- create a cluster
- provision the cluster
- bring up a new cluster
- build a cluster from config
- set up a cluster

**{{t:cli.docs.cardLabels.for}}**

- create a cluster
- provision the cluster


<a id="cli-local-cluster-status"></a>
### 4.2 status

{{t:cli.commands.cluster.status.description}}

```bash
rdc cluster status [cluster]
```
<a id="cli-local-cluster-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show the clusters
- cluster status
- what clusters exist
- how are the cluster pools
- list clusters and pools

**{{t:cli.docs.cardLabels.for}}**

- show the clusters
- cluster status


<a id="cli-local-cluster-scale"></a>
### 4.3 scale

{{t:cli.commands.cluster.scale.description}}

```bash
rdc cluster scale <cluster> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--pool <pool>` | {{t:cli.commands.cluster.scale.poolOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--count <n>` | {{t:cli.commands.cluster.scale.countOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-cluster-scale-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- scale the cluster
- add more nodes to a pool
- shrink a cluster pool
- change the pool size
- resize the cluster

**{{t:cli.docs.cardLabels.for}}**

- scale the cluster
- add more nodes to a pool


<a id="cli-local-cluster-destroy"></a>
### 4.4 destroy

{{t:cli.commands.cluster.destroy.description}}

```bash
rdc cluster destroy <cluster> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.commands.cluster.destroy.forceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-cluster-destroy-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- delete a cluster
- destroy the cluster
- tear down the whole cluster
- remove a cluster and its nodes
- this cluster is no longer needed

**{{t:cli.docs.cardLabels.for}}**

- delete a cluster
- destroy the cluster


<a id="cli-local-cluster-kubeconfig"></a>
### 4.5 kubeconfig

{{t:cli.commands.cluster.kubeconfig.description}}

```bash
rdc cluster kubeconfig <cluster>
```

<a id="cli-local-cluster-fork"></a>
### 4.6 fork

{{t:cli.commands.cluster.fork.description}}

```bash
rdc cluster fork <cluster> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--tag <tag>` | {{t:cli.commands.cluster.fork.tagOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--to <dest-cluster>` | {{t:cli.commands.cluster.fork.toOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--writes <disposition>` | {{t:cli.commands.cluster.fork.writesOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--up` | {{t:cli.commands.cluster.fork.upOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-cluster-fork-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- clone a cluster
- fork the cluster
- copy a cluster with its data
- make a test copy of the cluster
- duplicate the whole cluster

**{{t:cli.docs.cardLabels.for}}**

- clone a cluster
- fork the cluster


<a id="cli-local-cluster-migrate"></a>
### 4.7 migrate

{{t:cli.commands.cluster.migrate.description}}

```bash
rdc cluster migrate <cluster> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <machine>` | {{t:cli.commands.cluster.migrate.toOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-cluster-migrate-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- move the cluster
- migrate the cluster elsewhere
- relocate a cluster
- shift the cluster to new machines
- transfer a cluster

**{{t:cli.docs.cardLabels.for}}**

- move the cluster
- migrate the cluster elsewhere


<a id="cli-local-cluster-join"></a>
### 4.8 join

{{t:cli.commands.cluster.join.description}}

```bash
rdc cluster join <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--cluster <name>` | {{t:cli.commands.cluster.join.clusterOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-cluster-join-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- add a machine to the cluster
- join a node to a cluster
- make this machine a cluster agent
- grow the cluster with a new node
- enroll a server in the cluster

**{{t:cli.docs.cardLabels.for}}**

- add a machine to the cluster
- join a node to a cluster


<a id="cli-local-cluster-evict"></a>
### 4.9 evict

{{t:cli.commands.cluster.evict.description}}

```bash
rdc cluster evict <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.commands.cluster.evict.forceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-cluster-evict-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- remove a node from the cluster
- evict a node
- take this machine out of the cluster
- kick a node out
- drop a cluster member

**{{t:cli.docs.cardLabels.for}}**

- remove a node from the cluster
- evict a node


<a id="cli-local-cluster-rehearse"></a>
### 4.10 rehearse

{{t:cli.commands.cluster.rehearse.description}}

```bash
rdc cluster rehearse <cluster> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--on <dest-cluster>` | {{t:cli.commands.cluster.rehearse.onOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--tag <tag>` | {{t:cli.commands.cluster.rehearse.tagOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-cluster-rehearse-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- rehearse a cluster change
- test a cluster in a throwaway copy
- boot a disposable cluster fork
- dry run the cluster before touching it
- try the cluster and discard it

**{{t:cli.docs.cardLabels.for}}**

- rehearse a cluster change
- test a cluster in a throwaway copy


<a id="cli-local-cluster-snapshot"></a>
### 4.11 snapshot

{{t:cli.commands.cluster.snapshot.description}}

<a id="cli-local-cluster-snapshot-create"></a>
#### create

{{t:cli.commands.cluster.snapshot.create.description}}

```bash
rdc cluster snapshot create <cluster> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--snapshot <label>` | {{t:cli.commands.cluster.snapshot.create.labelOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-cluster-snapshot-create-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- snapshot the cluster
- take a cluster snapshot
- save the cluster state
- checkpoint the entire cluster
- back up cluster state

**{{t:cli.docs.cardLabels.for}}**

- snapshot the cluster
- take a cluster snapshot


<a id="cli-local-cluster-snapshot-list"></a>
#### list

{{t:cli.commands.cluster.snapshot.list.description}}

```bash
rdc cluster snapshot list <cluster> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-cluster-snapshot-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- list cluster snapshots
- what snapshots does the cluster have
- show cluster snapshots
- which cluster checkpoints exist
- cluster snapshot history

**{{t:cli.docs.cardLabels.for}}**

- list cluster snapshots
- what snapshots does the cluster have


---

<a id="cli-local-group-mcp"></a>
## 5. {{t:cli.docs.sectionTitles.mcp}}

{{t:cli.commands.mcp.description}}

<a id="cli-local-mcp-serve"></a>
### 5.1 serve

{{t:cli.commands.mcp.serve.description}}

```bash
rdc mcp serve [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--config <name>` | {{t:cli.commands.mcp.serve.configOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--timeout <ms>` | {{t:cli.commands.mcp.serve.timeoutOption}} | {{t:cli.docs.optionLabels.no}} | `120000` |


---

<a id="cli-local-group-repo"></a>
## 6. {{t:cli.docs.sectionTitles.repo}}

{{t:cli.commands.repo.description}}

<a id="cli-local-repo-up"></a>
### 6.1 up

{{t:cli.commands.repo.up.description}}

```bash
rdc repo up [ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--no-start` | {{t:cli.commands.repo.up.noStartOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-checkpoint` | {{t:cli.commands.repo.up.skipCheckpointOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--tls` | {{t:cli.commands.repo.up.tlsOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-wait` | {{t:cli.commands.repo.up.noWaitOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--all` | {{t:cli.commands.repo.up.allOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.repo.batchMachineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--include-forks` | {{t:cli.commands.repo.upAll.includeForksOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--parallel` | {{t:cli.commands.repo.upAll.parallelOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--concurrency <n>` | {{t:cli.commands.repo.upAll.concurrencyOption}} | {{t:cli.docs.optionLabels.no}} | `3` |
| `-y, --yes` | {{t:cli.commands.repo.yesOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-up-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- start a repository
- deploy the app
- bring a repo up
- update and restart the repo
- run the application

**{{t:cli.docs.cardLabels.for}}**

- start a repository
- deploy the app


<a id="cli-local-repo-down"></a>
### 6.2 down

{{t:cli.commands.repo.down.description}}

```bash
rdc repo down [ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--unmount` | {{t:cli.commands.repo.down.unmountOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--checkpoint` | {{t:cli.commands.repo.down.checkpointOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--all` | {{t:cli.commands.repo.down.allOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.repo.batchMachineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--parallel` | {{t:cli.commands.repo.upAll.parallelOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--concurrency <n>` | {{t:cli.commands.repo.upAll.concurrencyOption}} | {{t:cli.docs.optionLabels.no}} | `3` |
| `-y, --yes` | {{t:cli.commands.repo.yesOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-down-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- stop a repository
- bring a repo down
- shut down the app
- stop the containers
- turn the repo off

**{{t:cli.docs.cardLabels.for}}**

- stop a repository
- bring a repo down


<a id="cli-local-repo-status"></a>
### 6.3 status

{{t:cli.commands.repo.status.description}}

```bash
rdc repo status <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- repo status
- is the repo running
- show repository state
- how many containers are up
- how much disk does the repo use

**{{t:cli.docs.cardLabels.for}}**

- repo status
- is the repo running


<a id="cli-local-repo-health"></a>
### 6.4 health

{{t:cli.commands.repo.health.description}}

```bash
rdc repo health <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-health-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- is the repo healthy
- run repo health checks
- health of a repository
- check the app health
- did the repo pass its checks

**{{t:cli.docs.cardLabels.for}}**

- is the repo healthy
- run repo health checks


<a id="cli-local-repo-repair"></a>
### 6.5 repair

{{t:cli.commands.repo.repair.description}}

```bash
rdc repo repair <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.repo.repair.optionDryRun}} | {{t:cli.docs.optionLabels.no}} | - |
| `--with-backup` | {{t:cli.commands.repo.repair.optionWithBackup}} | {{t:cli.docs.optionLabels.no}} | - |
| `--window-override` | {{t:cli.commands.repo.repair.optionWindowOverride}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.commands.repo.repair.optionYes}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-repair-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- repair a repo
- fix repository problems
- run the repair function
- auto fix the app
- health failed, repair the repo

**{{t:cli.docs.cardLabels.for}}**

- repair a repo
- fix repository problems


<a id="cli-local-repo-cat"></a>
### 6.6 cat

{{t:cli.commands.repo.cat.description}}

```bash
rdc repo cat <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--remote-file <path>` | {{t:cli.commands.repo.cat.remoteFileOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--max-bytes <n>` | {{t:cli.commands.repo.cat.maxBytesOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--offset <n>` | {{t:cli.commands.repo.cat.offsetOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--head <lines>` | {{t:cli.commands.repo.cat.headOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--tail <lines>` | {{t:cli.commands.repo.cat.tailOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--stat` | {{t:cli.commands.repo.cat.statOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force-binary` | {{t:cli.commands.repo.cat.forceBinaryOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-cat-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- read a file in a repo
- show a file from a repository
- cat a file in the repo
- print part of a file
- look at a file inside the repo

**{{t:cli.docs.cardLabels.for}}**

- read a file in a repo
- show a file from a repository


<a id="cli-local-repo-diff"></a>
### 6.7 diff

{{t:cli.commands.repo.diff.description}}

```bash
rdc repo diff <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--base <ref>` | {{t:cli.commands.repo.diff.baseOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--name-only` | {{t:cli.commands.repo.diff.nameOnlyOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--stat` | {{t:cli.commands.repo.diff.statOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--content [path]` | {{t:cli.commands.repo.diff.contentOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--fast` | {{t:cli.commands.repo.diff.fastOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-diff-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- diff two repos
- what changed between forks
- compare a fork with its parent
- file differences between repositories
- show added and modified files

**{{t:cli.docs.cardLabels.for}}**

- diff two repos
- what changed between forks


<a id="cli-local-repo-list"></a>
### 6.8 list

{{t:cli.commands.repo.list.description}}

```bash
rdc repo list [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--datastore <name>` | {{t:cli.commands.repo.list.datastoreOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- list repositories
- what repos exist
- show the repos
- which repositories are on this machine
- list apps

**{{t:cli.docs.cardLabels.for}}**

- list repositories
- what repos exist


<a id="cli-local-repo-create"></a>
### 6.9 create

{{t:cli.commands.repo.create.description}}

```bash
rdc repo create <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--datastore <name>` | {{t:cli.commands.repo.create.datastoreOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--size <size>` | {{t:cli.commands.repo.create.sizeOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-docker` | {{t:cli.commands.repo.create.noDockerOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-create-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- create a repository
- make a new repo
- set up a new app repository
- add a repo on a machine
- new repository

**{{t:cli.docs.cardLabels.for}}**

- create a repository
- make a new repo


<a id="cli-local-repo-delete"></a>
### 6.10 delete

{{t:cli.commands.repo.delete.description}}

```bash
rdc repo delete <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--archive-config` | {{t:cli.commands.repo.delete.archiveOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--purge-backups` | {{t:cli.commands.repo.delete.purgeBackupsOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-delete-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- delete a repository
- remove a repo and its data
- destroy a repo
- get rid of this repository
- wipe a repo

**{{t:cli.docs.cardLabels.for}}**

- delete a repository
- remove a repo and its data


<a id="cli-local-repo-commit"></a>
### 6.11 commit

{{t:cli.commands.repo.commit.description}}

```bash
rdc repo commit <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--message <msg>` | {{t:cli.commands.repo.commit.messageOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--author <author>` | {{t:cli.commands.repo.commit.authorOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-commit-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- commit a fork
- freeze the changes as a commit
- save the working fork as a commit
- make an immutable commit
- record the fork state

**{{t:cli.docs.cardLabels.for}}**

- commit a fork
- freeze the changes as a commit


<a id="cli-local-repo-branch"></a>
### 6.12 branch

{{t:cli.commands.repo.branch.description}}

```bash
rdc repo branch <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--branch <branch>` | {{t:cli.commands.repo.branch.branchOption}} | {{t:cli.docs.optionLabels.yes}} | - |


<a id="cli-local-repo-checkout"></a>
### 6.13 checkout

{{t:cli.commands.repo.checkout.description}}

```bash
rdc repo checkout <commit-or-branch-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--tag <name>` | {{t:cli.commands.repo.checkout.tagOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--from <workingFork>` | {{t:cli.commands.repo.checkout.fromOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-checkout-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- check out a commit
- get a working copy of a commit
- make a writable fork from a commit
- switch a fork to a commit
- open a commit for editing

**{{t:cli.docs.cardLabels.for}}**

- check out a commit
- get a working copy of a commit


<a id="cli-local-repo-log"></a>
### 6.14 log

{{t:cli.commands.repo.log.description}}

```bash
rdc repo log <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-log-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show commit history
- repo log
- what commits led here
- history of a fork
- walk the commits

**{{t:cli.docs.cardLabels.for}}**

- show commit history
- repo log


<a id="cli-local-repo-merge"></a>
### 6.15 merge

{{t:cli.commands.repo.merge.description}}

```bash
rdc repo merge <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--from <source>` | {{t:cli.commands.repo.merge.fromOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--force` | {{t:cli.commands.repo.merge.forceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--resolve <ours|theirs>` | {{t:cli.commands.repo.merge.resolveOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--base <guid>` | {{t:cli.commands.repo.merge.baseOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-merge-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- merge a fork
- merge a commit into a working fork
- combine two forks
- bring changes into the fork
- merge changes from a commit

**{{t:cli.docs.cardLabels.for}}**

- merge a fork
- merge a commit into a working fork


<a id="cli-local-repo-gc"></a>
### 6.16 gc

{{t:cli.commands.repo.gc.description}}

```bash
rdc repo gc [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--apply` | {{t:cli.commands.repo.gc.applyOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-gc-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- garbage collect commits
- clean up unreachable commits
- free space from old commits
- gc the repositories
- remove unreferenced commits

**{{t:cli.docs.cardLabels.for}}**

- garbage collect commits
- clean up unreachable commits


<a id="cli-local-repo-fork"></a>
### 6.17 fork

{{t:cli.commands.repo.fork.description}}

```bash
rdc repo fork <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--tag <name>` | {{t:cli.commands.repo.fork.tagOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--checkpoint` | {{t:cli.commands.repo.fork.checkpointOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--immutable` | {{t:cli.commands.repo.fork.immutableOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--read-only` | {{t:cli.commands.repo.fork.readOnlyOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--writable <path>` | {{t:cli.commands.repo.fork.writableOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--up` | {{t:cli.commands.repo.fork.upOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-wait` | {{t:cli.commands.repo.fork.detachOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-fork-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- fork a repository
- make a copy of the repo to test
- clone a repo quickly
- copy a repo with its data
- create a test fork

**{{t:cli.docs.cardLabels.for}}**

- fork a repository
- make a copy of the repo to test


<a id="cli-local-repo-replicate"></a>
### 6.18 replicate

{{t:cli.commands.repo.replicate.description}}

```bash
rdc repo replicate <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--replicas <n>` | {{t:cli.commands.repo.replicate.replicasOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--image <image>` | {{t:cli.commands.repo.replicate.imageOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--port <port>` | {{t:cli.commands.repo.replicate.portOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--pvc <name>` | {{t:cli.commands.repo.replicate.pvcOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--primary-app <label>` | {{t:cli.commands.repo.replicate.primaryAppOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--headless` | {{t:cli.commands.repo.replicate.headlessOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--refresh <interval>` | {{t:cli.commands.repo.replicate.refreshOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-repo-replicate-status"></a>
#### status

{{t:cli.commands.repo.replicate.status.description}}

```bash
rdc repo replicate status <ref>
```
<a id="cli-local-repo-replicate-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- replica status
- show replicas
- which replica sets exist
- are replicas current
- list replication

**{{t:cli.docs.cardLabels.for}}**

- replica status
- show replicas


<a id="cli-local-repo-replicate-remove"></a>
#### remove

{{t:cli.commands.repo.replicate.remove.description}}

```bash
rdc repo replicate remove <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-replicate-remove-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- remove replicas
- delete a replica set
- stop replicating a repo
- tear down replication
- drop the replicas

**{{t:cli.docs.cardLabels.for}}**

- remove replicas
- delete a replica set


<a id="cli-local-repo-replicate-refresh"></a>
#### refresh

{{t:cli.commands.repo.replicate.refresh.description}}

```bash
rdc repo replicate refresh <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-replicate-refresh-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- refresh replicas
- update the replica set
- roll replicas to a new snapshot
- resync replicas
- replace replicas with the latest

**{{t:cli.docs.cardLabels.for}}**

- refresh replicas
- update the replica set


<a id="cli-local-repo-canary"></a>
### 6.19 canary

{{t:cli.commands.repo.canary.description}}

<a id="cli-local-repo-canary-status"></a>
#### status

{{t:cli.commands.repo.canary.status.description}}

```bash
rdc repo canary status <ref>
```
<a id="cli-local-repo-canary-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- canary status
- show the canaries
- what canaries are running
- list canary sets
- how much traffic goes to the canary

**{{t:cli.docs.cardLabels.for}}**

- canary status
- show the canaries


<a id="cli-local-repo-canary-weight"></a>
#### weight

{{t:cli.commands.repo.canary.weight.description}}

```bash
rdc repo canary weight <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--weight <percent>` | {{t:cli.commands.repo.canary.weightOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-canary-weight-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- change canary weight
- increase canary traffic
- send more traffic to the canary
- lower the canary percentage
- set the canary share

**{{t:cli.docs.cardLabels.for}}**

- change canary weight
- increase canary traffic


<a id="cli-local-repo-canary-remove"></a>
#### remove

{{t:cli.commands.repo.canary.remove.description}}

```bash
rdc repo canary remove <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-canary-remove-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- remove a canary
- stop the canary
- end a canary release
- delete the canary
- tear down the canary

**{{t:cli.docs.cardLabels.for}}**

- remove a canary
- stop the canary


<a id="cli-local-repo-canary-create"></a>
#### create

{{t:cli.commands.repo.canary.create.description}}

```bash
rdc repo canary create <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--image <image>` | {{t:cli.commands.repo.canary.imageOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--port <port>` | {{t:cli.commands.repo.canary.portOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--weight <percent>` | {{t:cli.commands.repo.canary.weightOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--service <name>` | {{t:cli.commands.repo.canary.serviceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--replicas <n>` | {{t:cli.commands.repo.canary.replicasOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-canary-create-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- start a canary
- try a new image on some traffic
- canary release
- roll out gradually
- test a new version on a percent of users

**{{t:cli.docs.cardLabels.for}}**

- start a canary
- try a new image on some traffic


<a id="cli-local-repo-resize"></a>
### 6.20 resize

{{t:cli.commands.repo.resize.description}}

```bash
rdc repo resize <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--size <size>` | {{t:cli.commands.repo.resize.sizeOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-resize-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- resize a repo
- shrink a repository
- change repo size offline
- make a repo smaller
- resize the disk image

**{{t:cli.docs.cardLabels.for}}**

- resize a repo
- shrink a repository


<a id="cli-local-repo-expand"></a>
### 6.21 expand

{{t:cli.commands.repo.expand.description}}

```bash
rdc repo expand <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--size <size>` | {{t:cli.commands.repo.resize.sizeOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-expand-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- grow a repo without downtime
- expand a mounted repository
- make the repo bigger online
- add space to a running repo
- online grow of a repository

**{{t:cli.docs.cardLabels.for}}**

- grow a repo without downtime
- expand a mounted repository


<a id="cli-local-repo-trim"></a>
### 6.22 trim

{{t:cli.commands.repo.trim.description}}

```bash
rdc repo trim [ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--docker` | {{t:cli.commands.repo.trim.dockerOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--docker-volumes` | {{t:cli.commands.repo.trim.dockerVolumesOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--report-only` | {{t:cli.commands.repo.trim.reportOnlyOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-trim-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- trim repositories
- return free space to the pool
- reclaim unused space
- shrink repo images
- release free blocks

**{{t:cli.docs.cardLabels.for}}**

- trim repositories
- return free space to the pool


<a id="cli-local-repo-prune"></a>
### 6.23 prune

{{t:cli.commands.repo.prune.description}}

```bash
rdc repo prune [ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--apply` | {{t:cli.commands.repo.prune.applyOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--offline` | {{t:cli.commands.repo.prune.offlineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--all-images` | {{t:cli.commands.repo.prune.allImagesOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-trim` | {{t:cli.commands.repo.prune.noTrimOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-prune-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- prune a repo
- reclaim docker space
- free docker storage
- clean unused images in a repo
- how much docker space can be freed

**{{t:cli.docs.cardLabels.for}}**

- prune a repo
- reclaim docker space


<a id="cli-local-repo-policy"></a>
### 6.24 policy

{{t:cli.commands.repo.policy.description}}

<a id="cli-local-repo-policy-set"></a>
#### set

{{t:cli.commands.repo.policy.set.description}}

```bash
rdc repo policy set [ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--auto-grow <bool>` | {{t:cli.commands.repo.policy.set.autoGrowOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--max-quota <size>` | {{t:cli.commands.repo.policy.set.maxQuotaOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--grow-threshold <percent>` | {{t:cli.commands.repo.policy.set.growThresholdOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--grow-step <step>` | {{t:cli.commands.repo.policy.set.growStepOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--grow-when-free-bytes <size>` | {{t:cli.commands.repo.policy.set.growWhenFreeBytesOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--auto-trim <bool>` | {{t:cli.commands.repo.policy.set.autoTrimOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--trim-interval <hours>` | {{t:cli.commands.repo.policy.set.trimIntervalOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--memory-max <size>` | {{t:cli.commands.repo.policy.set.memoryMaxOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--memory-high <size>` | {{t:cli.commands.repo.policy.set.memoryHighOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cpu-max <cores>` | {{t:cli.commands.repo.policy.set.cpuMaxOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--io-max <limits>` | {{t:cli.commands.repo.policy.set.ioMaxOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--pids-max <count>` | {{t:cli.commands.repo.policy.set.pidsMaxOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ram-volume <size>` | {{t:cli.commands.repo.policy.set.ramVolumeOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--clear-limits` | {{t:cli.commands.repo.policy.set.clearLimitsOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--egress <policy>` | {{t:cli.commands.repo.policy.set.egressOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--egress-shells <mode>` | {{t:cli.commands.repo.policy.set.egressShellsOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.repo.policy.set.forceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-policy-set-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- set the size policy
- change the repo size limit
- update policy defaults
- override policy for one repo
- configure repo sizing

**{{t:cli.docs.cardLabels.for}}**

- set the size policy
- change the repo size limit


<a id="cli-local-repo-policy-get"></a>
#### get

{{t:cli.commands.repo.policy.get.description}}

```bash
rdc repo policy get [ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-policy-get-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show the size policy
- what is the repo size policy
- get the effective policy
- how large may a repo grow
- display policy

**{{t:cli.docs.cardLabels.for}}**

- show the size policy
- what is the repo size policy


<a id="cli-local-repo-push"></a>
### 6.25 push

{{t:cli.commands.repo.push.description}}

```bash
rdc repo push <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <remote>` | {{t:cli.commands.repo.push.optionTo}} | {{t:cli.docs.optionLabels.no}} | - |
| `--to-machine <machine>` | — | {{t:cli.docs.optionLabels.no}} | - |
| `--provision <provider>` | {{t:cli.commands.repo.push.optionProvision}} | {{t:cli.docs.optionLabels.no}} | - |
| `--checkpoint` | {{t:cli.commands.repo.push.optionCheckpoint}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.repo.push.optionForce}} | {{t:cli.docs.optionLabels.no}} | - |
| `--bwlimit <limit>` | {{t:cli.commands.repo.push.optionBwlimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--delta-base <guid>` | {{t:cli.commands.repo.push.optionDeltaBase}} | {{t:cli.docs.optionLabels.no}} | - |
| `--strategy <strategy>` | {{t:cli.commands.repo.push.optionStrategy}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-push-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- push a repo
- send a repository to another machine
- copy a repo to a server
- upload a repository to a machine
- replicate a repo elsewhere

**{{t:cli.docs.cardLabels.for}}**

- push a repo
- send a repository to another machine


<a id="cli-local-repo-pull"></a>
### 6.26 pull

{{t:cli.commands.repo.pull.description}}

```bash
rdc repo pull <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--from <remote>` | {{t:cli.commands.repo.pull.optionFrom}} | {{t:cli.docs.optionLabels.no}} | - |
| `--from-machine <machine>` | — | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.repo.pull.optionForce}} | {{t:cli.docs.optionLabels.no}} | - |
| `--up` | {{t:cli.commands.repo.pull.optionUp}} | {{t:cli.docs.optionLabels.no}} | - |
| `--bwlimit <limit>` | {{t:cli.commands.repo.push.optionBwlimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--delta-base <guid>` | {{t:cli.commands.repo.pull.optionDeltaBase}} | {{t:cli.docs.optionLabels.no}} | - |
| `--strategy <strategy>` | {{t:cli.commands.repo.push.optionStrategy}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-pull-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- pull a repo
- fetch a repository from another machine
- copy a repo here
- get a repo from a remote machine
- download a repository

**{{t:cli.docs.cardLabels.for}}**

- pull a repo
- fetch a repository from another machine


<a id="cli-local-repo-migrate"></a>
### 6.27 migrate

{{t:cli.commands.repo.migrate.description}}

```bash
rdc repo migrate <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <place>` | {{t:cli.commands.repo.migrate.optionTo}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--provision <provider>` | {{t:cli.commands.repo.migrate.optionProvision}} | {{t:cli.docs.optionLabels.no}} | - |
| `--bwlimit <limit>` | {{t:cli.commands.repo.push.optionBwlimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--checkpoint` | {{t:cli.commands.repo.migrate.optionCheckpoint}} | {{t:cli.docs.optionLabels.no}} | - |
| `--delta-base <guid>` | {{t:cli.commands.repo.migrate.optionDeltaBase}} | {{t:cli.docs.optionLabels.no}} | - |
| `--strategy <strategy>` | {{t:cli.commands.repo.migrate.optionStrategy}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-dns` | {{t:cli.commands.repo.migrate.optionSkipDns}} | {{t:cli.docs.optionLabels.no}} | - |
| `--keep-source` | {{t:cli.commands.repo.migrate.optionKeepSource}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-migrate-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- migrate a repo
- move a repository to another machine
- live migrate the app
- relocate a repo to a new server
- transfer a repo with no downtime

**{{t:cli.docs.cardLabels.for}}**

- migrate a repo
- move a repository to another machine


<a id="cli-local-repo-sync"></a>
### 6.28 sync

{{t:cli.commands.repo.sync.description}}

<a id="cli-local-repo-sync-upload"></a>
#### upload

{{t:cli.commands.repo.sync.upload.description}}

```bash
rdc repo sync upload <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--local <paths...>` | {{t:cli.options.localPaths}} | {{t:cli.docs.optionLabels.no}} | - |
| `--remote <path>` | {{t:cli.options.remotePath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--remote-file <path>` | {{t:cli.options.remoteFileUpload}} | {{t:cli.docs.optionLabels.no}} | - |
| `--mirror` | {{t:cli.options.mirrorUpload}} | {{t:cli.docs.optionLabels.no}} | - |
| `--verify` | {{t:cli.options.verifyChecksum}} | {{t:cli.docs.optionLabels.no}} | - |
| `--confirm` | {{t:cli.options.confirmSync}} | {{t:cli.docs.optionLabels.no}} | - |
| `--exclude <patterns...>` | {{t:cli.options.excludePatterns}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-repo-sync-download"></a>
#### download

{{t:cli.commands.repo.sync.download.description}}

```bash
rdc repo sync download <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--local <path>` | {{t:cli.options.localPath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--remote <path>` | {{t:cli.options.remotePath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--remote-file <path>` | {{t:cli.options.remoteFile}} | {{t:cli.docs.optionLabels.no}} | - |
| `--mirror` | {{t:cli.options.mirrorDownload}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.options.forceMirror}} | {{t:cli.docs.optionLabels.no}} | - |
| `--verify` | {{t:cli.options.verifyChecksum}} | {{t:cli.docs.optionLabels.no}} | - |
| `--confirm` | {{t:cli.options.confirmSync}} | {{t:cli.docs.optionLabels.no}} | - |
| `--exclude <patterns...>` | {{t:cli.options.excludePatterns}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-repo-sync-status"></a>
#### status

{{t:cli.commands.repo.sync.status.description}}

```bash
rdc repo sync status <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--local <path>` | {{t:cli.options.localPath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--remote <path>` | {{t:cli.options.remotePath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--remote-file <path>` | {{t:cli.options.remoteFile}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-repo-tunnel"></a>
### 6.29 tunnel

{{t:cli.commands.repo.tunnel.description}}

```bash
rdc repo tunnel <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-c, --container <name>` | {{t:cli.commands.repo.tunnel.containerOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--port <port>` | {{t:cli.commands.repo.tunnel.portOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--local <port>` | {{t:cli.commands.repo.tunnel.localOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--url-only` | {{t:cli.commands.repo.tunnel.urlOnlyOption}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-repo-secret"></a>
### 6.30 secret

{{t:cli.commands.repo.secret.description}}

<a id="cli-local-repo-secret-get"></a>
#### get

{{t:cli.commands.repo.secret.get.description}}

```bash
rdc repo secret get <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <KEY>` | {{t:cli.commands.repo.secret.keyOption}} | {{t:cli.docs.optionLabels.yes}} | - |

<a id="cli-local-repo-secret-get-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- check a secret
- is a secret set
- which mode is the secret in
- show the secret mode
- verify a repo secret exists

**{{t:cli.docs.cardLabels.for}}**

- check a secret
- is a secret set


<a id="cli-local-repo-secret-list"></a>
#### list

{{t:cli.commands.repo.secret.list.description}}

```bash
rdc repo secret list <ref>
```
<a id="cli-local-repo-secret-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- list secrets
- which secrets does the repo have
- show secret keys
- what secrets are set
- repo secret names

**{{t:cli.docs.cardLabels.for}}**

- list secrets
- which secrets does the repo have


<a id="cli-local-repo-secret-set"></a>
#### set

{{t:cli.commands.repo.secret.set.description}}

```bash
rdc repo secret set <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <KEY>` | {{t:cli.commands.repo.secret.keyOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--value <value>` | {{t:cli.commands.repo.secret.valueOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--mode <mode>` | {{t:cli.commands.repo.secret.modeOption}} | {{t:cli.docs.optionLabels.no}} | `file` |
| `--fork <policy>` | {{t:cli.commands.repo.secret.forkOption}} | {{t:cli.docs.optionLabels.no}} | `none` |
| `--test-value <value>` | {{t:cli.commands.repo.secret.testValueOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--current <value>` | {{t:cli.commands.repo.secret.currentOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--rotate-secret` | {{t:cli.commands.repo.secret.rotateOption}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-repo-secret-unset"></a>
#### unset

{{t:cli.commands.repo.secret.unset.description}}

```bash
rdc repo secret unset <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <KEY>` | {{t:cli.commands.repo.secret.keyOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--current <value>` | {{t:cli.commands.repo.secret.currentOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--rotate-secret` | {{t:cli.commands.repo.secret.rotateOption}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-repo-admin"></a>
### 6.31 admin

{{t:cli.commands.repo.admin.description}}

#### archive

{{t:cli.commands.repo.admin.archive.description}}

<a id="cli-local-repo-admin-archive-list"></a>
**list:**

{{t:cli.commands.repo.admin.archive.list.description}}

```bash
rdc repo admin archive list
```

<a id="cli-local-repo-admin-archive-purge"></a>
**purge:**

{{t:cli.commands.repo.admin.archive.purge.description}}

```bash
rdc repo admin archive purge [name] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--all` | {{t:cli.commands.repo.admin.archive.purge.allOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-repo-admin-archive-restore"></a>
**restore:**

{{t:cli.commands.repo.admin.archive.restore.description}}

```bash
rdc repo admin archive restore <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--new-name <name>` | {{t:cli.options.newName}} | {{t:cli.docs.optionLabels.no}} | - |


#### orphan

{{t:cli.commands.repo.admin.orphan.description}}

<a id="cli-local-repo-admin-orphan-list"></a>
**list:**

{{t:cli.commands.repo.admin.orphan.list.description}}

```bash
rdc repo admin orphan list <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--executor-events <file>` | {{t:cli.commands.repo.admin.orphan.list.executorEventsOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-repo-admin-orphan-delete"></a>
**delete:**

{{t:cli.commands.repo.admin.orphan.delete.description}}

```bash
rdc repo admin orphan delete <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force-delete-mounted` | {{t:cli.commands.repo.admin.orphan.delete.forceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-repo-admin-validate"></a>
#### validate

{{t:cli.commands.repo.admin.validate.description}}

```bash
rdc repo admin validate <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-admin-validate-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- validate a repository
- check repo integrity
- is the repo intact
- run integrity checks on a repo
- verify repository structure

**{{t:cli.docs.cardLabels.for}}**

- validate a repository
- check repo integrity


<a id="cli-local-repo-admin-fsck"></a>
#### fsck

{{t:cli.commands.repo.admin.fsck.description}}

```bash
rdc repo admin fsck [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-admin-fsck-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- check config references
- fsck the repos
- find dangling config refs
- does the config match the machine
- verify config against objects

**{{t:cli.docs.cardLabels.for}}**

- check config references
- fsck the repos


<a id="cli-local-repo-admin-ownership"></a>
#### ownership

{{t:cli.commands.repo.admin.ownership.description}}

```bash
rdc repo admin ownership <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--uid <uid>` | {{t:cli.commands.repo.admin.ownership.uidOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--root-owned` | {{t:cli.commands.repo.admin.ownership.rootOwnedOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.commands.repo.admin.ownership.dryRunOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--undo` | {{t:cli.commands.repo.admin.ownership.undoOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-admin-ownership-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- change repo ownership
- fix file ownership of a repo
- set the repository uid
- files are owned by the wrong user
- chown the repository

**{{t:cli.docs.cardLabels.for}}**

- change repo ownership
- fix file ownership of a repo


#### autostart

{{t:cli.commands.repo.admin.autostart.description}}

<a id="cli-local-repo-admin-autostart-enable"></a>
**enable:**

{{t:cli.commands.repo.admin.autostart.enable.description}}

```bash
rdc repo admin autostart enable [ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-admin-autostart-enable-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- enable autostart
- start a repo at boot
- make repos come back after reboot
- turn on autostart for all
- autostart the repository

**{{t:cli.docs.cardLabels.for}}**

- enable autostart
- start a repo at boot


<a id="cli-local-repo-admin-autostart-disable"></a>
**disable:**

{{t:cli.commands.repo.admin.autostart.disable.description}}

```bash
rdc repo admin autostart disable [ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-admin-autostart-disable-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- disable autostart
- stop a repo starting at boot
- turn off autostart for everything
- do not start this repo on reboot
- remove autostart

**{{t:cli.docs.cardLabels.for}}**

- disable autostart
- stop a repo starting at boot


<a id="cli-local-repo-admin-autostart-list"></a>
**list:**

{{t:cli.commands.repo.admin.autostart.list.description}}

```bash
rdc repo admin autostart list [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-admin-autostart-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- which repos autostart
- list autostart repos
- what starts at boot
- show autostart repositories
- autostart status

**{{t:cli.docs.cardLabels.for}}**

- which repos autostart
- list autostart repos


#### template

{{t:cli.commands.repo.admin.template.description}}

<a id="cli-local-repo-admin-template-list"></a>
**list:**

{{t:cli.commands.repo.admin.template.list.description}}

```bash
rdc repo admin template list
```

<a id="cli-local-repo-admin-template-apply"></a>
**apply:**

{{t:cli.commands.repo.admin.template.apply.description}}

```bash
rdc repo admin template apply <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--template <name>` | {{t:cli.commands.repo.admin.template.apply.templateOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--file <path>` | {{t:cli.commands.repo.admin.template.fileOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--grand <name>` | {{t:cli.commands.repo.up.grandOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-admin-template-apply-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- apply a template
- use a template on a repo
- set a repo up from a template
- initialize a repo from a template
- apply template files

**{{t:cli.docs.cardLabels.for}}**

- apply a template
- use a template on a repo


<a id="cli-local-repo-promote"></a>
### 6.32 promote

{{t:cli.commands.repo.promote.description}}

```bash
rdc repo promote <fork-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-promote-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- promote a fork
- make the fork production
- replace the parent with this fork
- go live with the fork
- swap the fork in as production

**{{t:cli.docs.cardLabels.for}}**

- promote a fork
- make the fork production


<a id="cli-local-repo-logs"></a>
### 6.33 logs

{{t:cli.commands.repo.logs.description}}

```bash
rdc repo logs <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-c, --container <name>` | {{t:cli.commands.repo.logs.containerOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-f, --follow` | {{t:cli.commands.repo.logs.followOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--lines <n>` | {{t:cli.commands.repo.logs.linesOption}} | {{t:cli.docs.optionLabels.no}} | `100` |
| `--timestamps` | {{t:cli.commands.repo.logs.timestampsOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-logs-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show repo logs
- container logs
- what is the app printing
- why is the app failing, show logs
- tail the logs

**{{t:cli.docs.cardLabels.for}}**

- show repo logs
- container logs


<a id="cli-local-repo-exec"></a>
### 6.34 exec

{{t:cli.commands.repo.exec.description}}

```bash
rdc repo exec <ref> <cmd...> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-c, --container <name>` | {{t:cli.commands.repo.exec.containerOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-i, --interactive` | {{t:cli.commands.repo.exec.interactiveOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-u, --user <user>` | {{t:cli.commands.repo.exec.userOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-exec-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- run a command in a container
- exec in the repo
- open a shell in the container
- execute something inside the app
- run a command in the repository

**{{t:cli.docs.cardLabels.for}}**

- run a command in a container
- exec in the repo


<a id="cli-local-repo-gpu"></a>
### 6.35 gpu

{{t:cli.commands.repo.gpu.description}}

<a id="cli-local-repo-gpu-grant"></a>
#### grant

{{t:cli.commands.repo.gpu.grant.description}}

```bash
rdc repo gpu grant <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--device <cdi-name>` | {{t:cli.commands.repo.gpu.deviceOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--exclusive` | {{t:cli.commands.repo.gpu.grant.exclusiveOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-gpu-grant-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- give a repo a gpu
- grant a gpu
- allow the repo to use the gpu
- attach a CDI device
- enable gpu for an app

**{{t:cli.docs.cardLabels.for}}**

- give a repo a gpu
- grant a gpu


<a id="cli-local-repo-gpu-revoke"></a>
#### revoke

{{t:cli.commands.repo.gpu.revoke.description}}

```bash
rdc repo gpu revoke <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--device <cdi-name>` | {{t:cli.commands.repo.gpu.deviceOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-gpu-revoke-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- take the gpu away from a repo
- revoke a gpu
- remove gpu access
- detach the CDI device
- stop the repo using the gpu

**{{t:cli.docs.cardLabels.for}}**

- take the gpu away from a repo
- revoke a gpu


<a id="cli-local-repo-flows"></a>
### 6.36 flows

{{t:cli.commands.repo.flows.description}}

```bash
rdc repo flows <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--since <when>` | {{t:cli.commands.repo.rowsSinceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--until <when>` | {{t:cli.commands.repo.rowsUntilOption}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-flows-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show network flows
- what connections did the repo make
- recorded network traffic
- list repo flows
- who is the repo talking to

**{{t:cli.docs.cardLabels.for}}**

- show network flows
- what connections did the repo make


<a id="cli-local-repo-opens"></a>
### 6.37 opens

{{t:cli.commands.repo.opens.description}}

```bash
rdc repo opens <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--since <when>` | {{t:cli.commands.repo.rowsSinceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--until <when>` | {{t:cli.commands.repo.rowsUntilOption}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-opens-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show file opens
- which files did the repo open
- recorded file access
- list opened files
- what files were touched

**{{t:cli.docs.cardLabels.for}}**

- show file opens
- which files did the repo open


<a id="cli-local-repo-privilege"></a>
### 6.38 privilege

{{t:cli.commands.repo.privilege.description}}

<a id="cli-local-repo-privilege-grant"></a>
#### grant

{{t:cli.commands.repo.privilege.grant.description}}

```bash
rdc repo privilege grant <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--root` | {{t:cli.commands.repo.privilege.grant.rootOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--path <path>` | {{t:cli.commands.repo.privilege.grant.pathOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-privilege-grant-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- grant a privilege to a repo
- let the repo access a path
- give lifecycle more access
- allow root for up and down
- add a privilege grant

**{{t:cli.docs.cardLabels.for}}**

- grant a privilege to a repo
- let the repo access a path


<a id="cli-local-repo-privilege-revoke"></a>
#### revoke

{{t:cli.commands.repo.privilege.revoke.description}}

```bash
rdc repo privilege revoke <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--root` | {{t:cli.commands.repo.privilege.revoke.rootOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--path <path>` | {{t:cli.commands.repo.privilege.revoke.pathOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-privilege-revoke-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- revoke a privilege
- remove a grant from a repo
- take away root access
- withdraw a path grant
- stop the extra reach

**{{t:cli.docs.cardLabels.for}}**

- revoke a privilege
- remove a grant from a repo


<a id="cli-local-repo-privilege-show"></a>
#### show

{{t:cli.commands.repo.privilege.show.description}}

```bash
rdc repo privilege show <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-privilege-show-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show privileges
- what grants does the repo have
- display the lifecycle grant
- what can up and down reach
- list repo privileges

**{{t:cli.docs.cardLabels.for}}**

- show privileges
- what grants does the repo have


<a id="cli-local-repo-freeze"></a>
### 6.39 freeze

{{t:cli.commands.repo.freeze.description}}

```bash
rdc repo freeze <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--maintenance-page` | {{t:cli.commands.repo.freeze.maintenancePageOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--max <duration>` | {{t:cli.commands.repo.freeze.maxOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-freeze-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- freeze a repo
- put a repo in maintenance
- stop writes to a repository
- serve a maintenance page
- pause writes

**{{t:cli.docs.cardLabels.for}}**

- freeze a repo
- put a repo in maintenance


<a id="cli-local-repo-thaw"></a>
### 6.40 thaw

{{t:cli.commands.repo.thaw.description}}

```bash
rdc repo thaw <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-thaw-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- thaw a repo
- unfreeze a repository
- end the maintenance mode
- resume writes
- lift the freeze

**{{t:cli.docs.cardLabels.for}}**

- thaw a repo
- unfreeze a repository


<a id="cli-local-repo-route"></a>
### 6.41 route

{{t:cli.commands.repo.route.description}}

<a id="cli-local-repo-route-switch"></a>
#### switch

{{t:cli.commands.repo.route.switch.description}}

```bash
rdc repo route switch <parent> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <fork>` | {{t:cli.commands.repo.route.switch.toOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-route-switch-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- switch routes to a fork
- send traffic to a fork
- route the domain to a fork
- cut over to the fork
- switch the live route

**{{t:cli.docs.cardLabels.for}}**

- switch routes to a fork
- send traffic to a fork


<a id="cli-local-repo-route-reset"></a>
#### reset

{{t:cli.commands.repo.route.reset.description}}

```bash
rdc repo route reset <parent> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-repo-route-reset-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- reset routes
- point routes back to the parent
- undo a route switch
- send traffic to the original repo
- restore the original route

**{{t:cli.docs.cardLabels.for}}**

- reset routes
- point routes back to the parent


<a id="cli-local-repo-import-check"></a>
### 6.42 import-check

{{t:cli.commands.repo.importCheck.description}}

```bash
rdc repo import-check [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.importCheck.optionMachine}} | {{t:cli.docs.optionLabels.no}} | - |
| `--path <dir>` | {{t:cli.commands.repo.importCheck.optionPath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--to <machine>` | {{t:cli.commands.repo.importCheck.optionTo}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-job"></a>
## 7. {{t:cli.docs.sectionTitles.job}}

{{t:cli.commands.job.description}}

<a id="cli-local-job-list"></a>
### 7.1 list

{{t:cli.commands.job.list.description}}

```bash
rdc job list [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.job.list.machineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--all` | {{t:cli.commands.job.list.allOption}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-job-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- what jobs are running
- list jobs
- show background jobs
- which detached jobs exist
- latest jobs on a machine

**{{t:cli.docs.cardLabels.for}}**

- what jobs are running
- list jobs


<a id="cli-local-job-status"></a>
### 7.2 status

{{t:cli.commands.job.status.description}}

```bash
rdc job status <job-id> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.job.ticketMachineOption}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-job-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- is the job done
- job status
- show a job's state
- did the job finish
- check a background job

**{{t:cli.docs.cardLabels.for}}**

- is the job done
- job status


<a id="cli-local-job-logs"></a>
### 7.3 logs

{{t:cli.commands.job.logs.description}}

```bash
rdc job logs <job-id> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.job.ticketMachineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-f, --follow` | {{t:cli.commands.job.logs.followOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--since-line <n>` | {{t:cli.commands.job.logs.sinceLineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-job-logs-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show job logs
- follow a job log
- what did the job print
- replay job output
- tail a background job

**{{t:cli.docs.cardLabels.for}}**

- show job logs
- follow a job log


<a id="cli-local-job-cancel"></a>
### 7.4 cancel

{{t:cli.commands.job.cancel.description}}

```bash
rdc job cancel <job-id> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.job.ticketMachineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-job-cancel-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- cancel a job
- stop a detached job
- kill the running job
- abort a background job
- terminate the job

**{{t:cli.docs.cardLabels.for}}**

- cancel a job
- stop a detached job


<a id="cli-local-job-gc"></a>
### 7.5 gc

{{t:cli.commands.job.gc.description}}

```bash
rdc job gc [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--older-than <duration>` | {{t:cli.commands.job.gc.olderThanOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-job-gc-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- clean up old jobs
- remove finished jobs
- delete job logs
- garbage collect jobs
- free space from finished jobs

**{{t:cli.docs.cardLabels.for}}**

- clean up old jobs
- remove finished jobs


<a id="cli-local-job-wait"></a>
### 7.6 wait

{{t:cli.commands.job.wait.description}}

```bash
rdc job wait <job-id> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.job.ticketMachineOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--timeout <duration>` | {{t:cli.commands.job.wait.timeoutOption}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-job-wait-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- wait for a job
- resume following a job
- block until the job finishes
- get the exit code of a job
- reattach to a detached job

**{{t:cli.docs.cardLabels.for}}**

- wait for a job
- resume following a job


<a id="cli-local-job-dismiss"></a>
### 7.7 dismiss

{{t:cli.commands.job.dismiss.description}}

```bash
rdc job dismiss [job-id...] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--stale` | {{t:cli.commands.job.dismiss.staleOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--older-than <duration>` | {{t:cli.commands.job.dismiss.olderThanOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-job-dismiss-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- dismiss a job ticket
- forget a job locally
- give up on a lost job
- drop a ticket for a job that vanished
- clear job tickets from the local side

**{{t:cli.docs.cardLabels.for}}**

- dismiss a job ticket
- forget a job locally


---

<a id="cli-local-group-incident"></a>
## 8. {{t:cli.docs.sectionTitles.incident}}

{{t:cli.commands.incident.description}}

<a id="cli-local-incident-status"></a>
### 8.1 status

{{t:cli.commands.incident.status.description}}

```bash
rdc incident status [id]
```
<a id="cli-local-incident-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show incidents
- what incidents are open
- incident deadline clocks
- how long until the incident deadline
- list security incidents

**{{t:cli.docs.cardLabels.for}}**

- show incidents
- what incidents are open


<a id="cli-local-incident-export"></a>
### 8.2 export

{{t:cli.commands.incident.export.description}}

```bash
rdc incident export <id> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--out <dir>` | {{t:cli.commands.incident.export.outOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--stage <stage>` | {{t:cli.commands.incident.export.stageOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--format <format>` | {{t:cli.commands.incident.export.formatOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.options.forceOutput}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-incident-declare"></a>
### 8.3 declare

{{t:cli.commands.incident.declare.description}}

```bash
rdc incident declare <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--since <when>` | {{t:cli.commands.repo.rowsSinceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--until <when>` | {{t:cli.commands.repo.rowsUntilOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--aware-at <when>` | {{t:cli.commands.incident.declare.awareAtOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--resume <id>` | {{t:cli.commands.incident.declare.resumeOption}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-incident-close"></a>
### 8.4 close

{{t:cli.commands.incident.close.description}}

```bash
rdc incident close <id>
```

---

<a id="cli-local-group-forensics"></a>
## 9. {{t:cli.docs.sectionTitles.forensics}}

{{t:cli.commands.forensics.description}}

<a id="cli-local-forensics-verify"></a>
### 9.1 verify

{{t:cli.commands.forensics.verify.description}}

```bash
rdc forensics verify [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dir <path>` | {{t:cli.commands.forensics.verify.dirOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--report <file>` | {{t:cli.commands.forensics.verify.reportOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--id <report-id>` | {{t:cli.commands.forensics.verify.idOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--since <when>` | {{t:cli.commands.forensics.verify.sinceOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--until <when>` | {{t:cli.commands.forensics.verify.untilOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--machine-key <machine=hex>` | {{t:cli.commands.forensics.verify.machineKeyOption}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-forensics-level"></a>
### 9.2 level

{{t:cli.commands.forensics.level.description}}

```bash
rdc forensics level <ref> <level>
```
<a id="cli-local-forensics-level-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- set the forensic level
- turn on forensic capture
- change how much is recorded
- raise the capture level of a repo
- record file opens and flows for a repo

**{{t:cli.docs.cardLabels.for}}**

- set the forensic level
- turn on forensic capture


---

<a id="cli-local-group-backup"></a>
## 10. {{t:cli.docs.sectionTitles.backup}}

{{t:cli.commands.backup.description}}

<a id="cli-local-backup-browse"></a>
### 10.1 browse

{{t:cli.commands.backup.browse.description}}

```bash
rdc backup browse <repo-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--path <subdir>` | {{t:cli.commands.backup.browse.optionPath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--depth <n>` | {{t:cli.commands.backup.browse.optionDepth}} | {{t:cli.docs.optionLabels.no}} | - |
| `--limit <n>` | {{t:cli.commands.backup.browse.optionLimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--at <time|snapshot>` | {{t:cli.commands.backup.browse.optionAt}} | {{t:cli.docs.optionLabels.no}} | - |
| `--from <storeId>` | {{t:cli.commands.backup.browse.optionFrom}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-browse-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- what files are in the backup
- browse a backup snapshot
- list files inside a snapshot
- look inside a stored backup
- show the files a repo contains

**{{t:cli.docs.cardLabels.for}}**

- what files are in the backup
- browse a backup snapshot


<a id="cli-local-backup-cancel"></a>
### 10.2 cancel

{{t:cli.commands.backup.cancel.description}}

```bash
rdc backup cancel [strategy] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-cancel-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- stop the running backup
- cancel the backup
- abort a backup in progress
- kill the backup job on the machine
- a backup was started by mistake, stop it

**{{t:cli.docs.cardLabels.for}}**

- stop the running backup
- cancel the backup


<a id="cli-local-backup-list"></a>
### 10.3 list

{{t:cli.commands.backup.list.description}}

```bash
rdc backup list [artifact-ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cli.docs.optionLabels.no}} | - |
| `--path <subdir>` | {{t:cli.commands.backup.list.optionPath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- what backups exist
- list backups on a machine
- show the backup artifacts
- which backups exist
- what can be restored from

**{{t:cli.docs.cardLabels.for}}**

- what backups exist
- list backups on a machine


<a id="cli-local-backup-manifests"></a>
### 10.4 manifests

{{t:cli.commands.backup.manifests.description}}

```bash
rdc backup manifests [repo-ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--limit <n>` | {{t:cli.commands.backup.manifests.optionLimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--before <cursor>` | {{t:cli.commands.backup.manifests.optionBefore}} | {{t:cli.docs.optionLabels.no}} | - |
| `--include-deleted` | {{t:cli.commands.backup.manifests.optionIncludeDeleted}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-manifests-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show backup manifests
- list snapshot manifests
- which snapshots are recorded on the server
- what snapshots does the server know
- list recorded backup snapshots

**{{t:cli.docs.cardLabels.for}}**

- show backup manifests
- list snapshot manifests


<a id="cli-local-backup-restore"></a>
### 10.5 restore

{{t:cli.commands.backup.restore.description}}

```bash
rdc backup restore <artifact-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--as <name>` | {{t:cli.commands.backup.restore.optionAs}} | {{t:cli.docs.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cli.docs.optionLabels.no}} | - |
| `--datastore <name>` | {{t:cli.commands.backup.restore.optionDatastore}} | {{t:cli.docs.optionLabels.no}} | - |
| `--at <time>` | {{t:cli.commands.backup.restore.optionAt}} | {{t:cli.docs.optionLabels.no}} | - |
| `--from <storeId>` | {{t:cli.commands.backup.restore.optionFrom}} | {{t:cli.docs.optionLabels.no}} | - |
| `--any-stream` | {{t:cli.commands.backup.restore.optionAnyStream}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-seed` | {{t:cli.commands.backup.restore.optionNoSeed}} | {{t:cli.docs.optionLabels.no}} | - |
| `--allow-unopenable` | {{t:cli.commands.backup.restore.optionAllowUnopenable}} | {{t:cli.docs.optionLabels.no}} | - |
| `--salvage` | {{t:cli.commands.backup.restore.optionSalvage}} | {{t:cli.docs.optionLabels.no}} | - |
| `--path <file-or-dir>` | {{t:cli.commands.backup.restore.optionPath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--to <dir>` | {{t:cli.commands.backup.restore.optionTo}} | {{t:cli.docs.optionLabels.no}} | - |
| `--up` | {{t:cli.commands.backup.restore.optionUp}} | {{t:cli.docs.optionLabels.no}} | - |
| `--health-window <seconds>` | {{t:cli.options.healthWindow}} | {{t:cli.docs.optionLabels.no}} | - |
| `--health-timeout <seconds>` | {{t:cli.options.healthTimeout}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-restore-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- restore the backup
- bring a backup back as a repository
- recover a repo from a snapshot
- restore a backup onto another machine
- rebuild a repo from its backup

**{{t:cli.docs.cardLabels.for}}**

- restore the backup
- bring a backup back as a repository


<a id="cli-local-backup-retention"></a>
### 10.6 retention

{{t:cli.commands.backup.retention.description}}

```bash
rdc backup retention [repo-ref]
```

<a id="cli-local-backup-retention-clear"></a>
#### clear

{{t:cli.commands.backup.retention.clear.description}}

```bash
rdc backup retention clear <repo-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--stream <id>` | {{t:cli.commands.backup.retention.optionStream}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-backup-retention-set"></a>
#### set

{{t:cli.commands.backup.retention.set.description}}

```bash
rdc backup retention set <repo-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--keep-last <n>` | {{t:cli.commands.backup.retention.optionKeepLast}} | {{t:cli.docs.optionLabels.no}} | - |
| `--keep-hourly <n>` | {{t:cli.commands.backup.retention.optionKeepHourly}} | {{t:cli.docs.optionLabels.no}} | - |
| `--keep-daily <n>` | {{t:cli.commands.backup.retention.optionKeepDaily}} | {{t:cli.docs.optionLabels.no}} | - |
| `--keep-weekly <n>` | {{t:cli.commands.backup.retention.optionKeepWeekly}} | {{t:cli.docs.optionLabels.no}} | - |
| `--keep-monthly <n>` | {{t:cli.commands.backup.retention.optionKeepMonthly}} | {{t:cli.docs.optionLabels.no}} | - |
| `--keep-yearly <n>` | {{t:cli.commands.backup.retention.optionKeepYearly}} | {{t:cli.docs.optionLabels.no}} | - |
| `--keep-within <duration>` | {{t:cli.commands.backup.retention.optionKeepWithin}} | {{t:cli.docs.optionLabels.no}} | - |
| `--stream <id>` | {{t:cli.commands.backup.retention.optionStream}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-backup-retention-preview"></a>
#### preview

{{t:cli.commands.backup.retention.preview.description}}

```bash
rdc backup retention preview <repo-ref>
```
<a id="cli-local-backup-retention-preview-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- what would retention delete
- preview the next backup sweep
- how much space will retention free
- which snapshots will be pruned
- dry run of backup retention

**{{t:cli.docs.cardLabels.for}}**

- what would retention delete
- preview the next backup sweep


<a id="cli-local-backup-run"></a>
### 10.7 run

{{t:cli.commands.backup.run.description}}

```bash
rdc backup run [strategy] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--repo <name>` | {{t:cli.commands.backup.run.optionRepo}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-run-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- back up now
- run a backup immediately
- take a backup of the repo
- start a backup right away
- make a backup before changing something

**{{t:cli.docs.cardLabels.for}}**

- back up now
- run a backup immediately


<a id="cli-local-backup-schedule"></a>
### 10.8 schedule

{{t:cli.commands.backup.schedule.description}}

```bash
rdc backup schedule [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--dry-run` | {{t:cli.commands.backup.schedule.optionDryRun}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.backup.schedule.optionForce}} | {{t:cli.docs.optionLabels.no}} | - |
| `--reset-failed` | {{t:cli.commands.backup.schedule.optionResetFailed}} | {{t:cli.docs.optionLabels.no}} | - |
| `--adopt-origin` | {{t:cli.commands.backup.schedule.optionAdoptOrigin}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-schedule-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- install the backup schedule
- deploy scheduled backups to a machine
- turn on timed backups
- push the backup timers to the server
- make backups run automatically

**{{t:cli.docs.cardLabels.for}}**

- install the backup schedule
- deploy scheduled backups to a machine


<a id="cli-local-backup-snapshot"></a>
### 10.9 snapshot

{{t:cli.commands.backup.snapshot.description}}

```bash
rdc backup snapshot <repo-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--reseed` | {{t:cli.commands.backup.snapshot.optionReseed}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.commands.backup.snapshot.optionDryRun}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cold` | {{t:cli.commands.backup.snapshot.optionCold}} | {{t:cli.docs.optionLabels.no}} | - |
| `--accept-identity-change` | {{t:cli.commands.backup.snapshot.optionAcceptIdentityChange}} | {{t:cli.docs.optionLabels.no}} | - |
| `--bwlimit <rate>` | {{t:cli.commands.backup.snapshot.optionBwlimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--parallelism <n>` | {{t:cli.commands.backup.snapshot.optionParallelism}} | {{t:cli.docs.optionLabels.no}} | - |
| `--read-bwlimit <rate>` | {{t:cli.commands.backup.snapshot.optionReadBwlimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--hash-parallelism <n>` | {{t:cli.commands.backup.snapshot.optionHashParallelism}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cpu-limit <percent>` | {{t:cli.commands.backup.snapshot.optionCpuLimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-snapshot-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- upload a snapshot to the store
- take an incremental backup snapshot
- snapshot to the backup store
- push a snapshot of the repo to backup storage
- create a store snapshot

**{{t:cli.docs.cardLabels.for}}**

- upload a snapshot to the store
- take an incremental backup snapshot


<a id="cli-local-backup-status"></a>
### 10.10 status

{{t:cli.commands.backup.status.description}}

```bash
rdc backup status [strategy] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- are the backups running
- show backup status
- did the scheduled backup run
- check the backup timers
- what is the backup state on this machine

**{{t:cli.docs.cardLabels.for}}**

- are the backups running
- show backup status


<a id="cli-local-backup-strategy"></a>
### 10.11 strategy

{{t:cli.commands.backup.strategy.description}}

<a id="cli-local-backup-strategy-set"></a>
#### set

{{t:cli.commands.backup.strategy.set.description}}

```bash
rdc backup strategy set <strategy> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--destination <name>` | {{t:cli.commands.backup.strategy.set.optionDestination}} | {{t:cli.docs.optionLabels.no}} | - |
| `--target <storeId>` | {{t:cli.commands.backup.strategy.set.optionTarget}} | {{t:cli.docs.optionLabels.no}} | - |
| `--replicate-from <storeId>` | {{t:cli.commands.backup.strategy.set.optionReplicateFrom}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cron <expression>` | {{t:cli.commands.backup.strategy.set.optionCron}} | {{t:cli.docs.optionLabels.no}} | - |
| `--mode <mode>` | {{t:cli.commands.backup.strategy.set.optionMode}} | {{t:cli.docs.optionLabels.no}} | - |
| `--bwlimit <limit>` | {{t:cli.commands.backup.strategy.set.optionBwlimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--read-bwlimit <limit>` | {{t:cli.commands.backup.strategy.set.optionReadBwlimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cpu-limit <percent>` | {{t:cli.commands.backup.strategy.set.optionCpuLimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--include <repos>` | {{t:cli.commands.backup.strategy.set.optionInclude}} | {{t:cli.docs.optionLabels.no}} | - |
| `--exclude <repos>` | {{t:cli.commands.backup.strategy.set.optionExclude}} | {{t:cli.docs.optionLabels.no}} | - |
| `--retention <spec>` | {{t:cli.commands.backup.strategy.set.optionRetention}} | {{t:cli.docs.optionLabels.no}} | - |
| `--rpo <duration>` | {{t:cli.commands.backup.strategy.set.optionRpo}} | {{t:cli.docs.optionLabels.no}} | - |
| `--repo-rpo <ref=duration>` | {{t:cli.commands.backup.strategy.set.optionRepoRpo}} | {{t:cli.docs.optionLabels.no}} | - |
| `--repo-cell-size <ref=size>` | {{t:cli.commands.backup.strategy.set.optionRepoCellSize}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-estimate` | {{t:cli.commands.backup.strategy.set.optionNoEstimate}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.commands.backup.strategy.set.optionDryRun}} | {{t:cli.docs.optionLabels.no}} | - |
| `--enable` | {{t:cli.commands.backup.strategy.set.optionEnable}} | {{t:cli.docs.optionLabels.no}} | - |
| `--disable` | {{t:cli.commands.backup.strategy.set.optionDisable}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-strategy-set-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- create a backup strategy
- change how often backups run
- add a backup destination
- update a strategy
- set the backup retention

**{{t:cli.docs.cardLabels.for}}**

- create a backup strategy
- change how often backups run


<a id="cli-local-backup-strategy-bind"></a>
#### bind

{{t:cli.commands.backup.strategy.bind.description}}

```bash
rdc backup strategy bind <strategy> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.yes}} | - |

<a id="cli-local-backup-strategy-bind-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- attach a backup strategy to a machine
- use this strategy on that machine
- bind a strategy
- apply a backup strategy to a server
- make a machine follow a strategy

**{{t:cli.docs.cardLabels.for}}**

- attach a backup strategy to a machine
- use this strategy on that machine


<a id="cli-local-backup-strategy-unbind"></a>
#### unbind

{{t:cli.commands.backup.strategy.unbind.description}}

```bash
rdc backup strategy unbind <strategy> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cli.docs.optionLabels.yes}} | - |

<a id="cli-local-backup-strategy-unbind-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- detach a strategy from a machine
- stop backups on this machine
- unbind a backup strategy
- remove the strategy from the server
- machine should no longer use this strategy

**{{t:cli.docs.cardLabels.for}}**

- detach a strategy from a machine
- stop backups on this machine


<a id="cli-local-backup-strategy-remove"></a>
#### remove

{{t:cli.commands.backup.strategy.remove.description}}

```bash
rdc backup strategy remove <strategy> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--destination <name>` | {{t:cli.commands.backup.strategy.remove.optionDestination}} | {{t:cli.docs.optionLabels.no}} | - |
| `--unbind` | {{t:cli.commands.backup.strategy.remove.optionUnbind}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-strategy-remove-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- delete a backup strategy
- remove a backup destination
- drop this strategy
- get rid of a backup plan
- remove where backups are sent

**{{t:cli.docs.cardLabels.for}}**

- delete a backup strategy
- remove a backup destination


<a id="cli-local-backup-strategy-list"></a>
#### list

{{t:cli.commands.backup.strategy.list.description}}

```bash
rdc backup strategy list
```
<a id="cli-local-backup-strategy-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- what backup strategies exist
- list backup strategies
- show the strategies
- which strategies are configured
- show all backup plans

**{{t:cli.docs.cardLabels.for}}**

- what backup strategies exist
- list backup strategies


<a id="cli-local-backup-strategy-show"></a>
#### show

{{t:cli.commands.backup.strategy.show.description}}

```bash
rdc backup strategy show [strategy]
```
<a id="cli-local-backup-strategy-show-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show a backup strategy
- what does this strategy do
- display strategy details
- how is this strategy configured
- read the backup plan

**{{t:cli.docs.cardLabels.for}}**

- show a backup strategy
- what does this strategy do


<a id="cli-local-backup-reconcile"></a>
### 10.12 reconcile

{{t:cli.commands.backup.reconcile.description}}

```bash
rdc backup reconcile [repo-ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.backup.reconcile.optionDryRun}} | {{t:cli.docs.optionLabels.no}} | - |
| `--check` | {{t:cli.commands.backup.reconcile.optionCheck}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-reconcile-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- fix the backup storage numbers
- the stored bytes ledger is wrong
- reconcile backup usage with the store
- backup usage does not match the store
- reset the stored bytes ledger

**{{t:cli.docs.cardLabels.for}}**

- fix the backup storage numbers
- the stored bytes ledger is wrong


<a id="cli-local-backup-usage"></a>
### 10.13 usage

{{t:cli.commands.backup.usage.description}}

```bash
rdc backup usage
```
<a id="cli-local-backup-usage-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- how much backup space is in use
- show the backup quota
- backup storage usage per repo
- is the backup limit near
- how big are the backups

**{{t:cli.docs.cardLabels.for}}**

- how much backup space is in use
- show the backup quota


<a id="cli-local-backup-verify"></a>
### 10.14 verify

{{t:cli.commands.backup.verify.description}}

```bash
rdc backup verify <repo-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--deep` | {{t:cli.commands.backup.verify.optionDeep}} | {{t:cli.docs.optionLabels.no}} | - |
| `--store` | {{t:cli.commands.backup.verify.optionStore}} | {{t:cli.docs.optionLabels.no}} | - |
| `--restore-test` | {{t:cli.commands.backup.verify.optionRestoreTest}} | {{t:cli.docs.optionLabels.no}} | - |
| `--restore-to <machine>` | {{t:cli.commands.backup.verify.optionRestoreTo}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-verify-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- verify the backups
- is the backup intact
- check the anchor against the store
- is all backup data present
- validate backup integrity

**{{t:cli.docs.cardLabels.for}}**

- verify the backups
- is the backup intact


<a id="cli-local-backup-snapshots"></a>
### 10.15 snapshots

{{t:cli.commands.backup.snapshots.description}}

<a id="cli-local-backup-snapshots-delete"></a>
#### delete

{{t:cli.commands.backup.snapshots.delete.description}}

```bash
rdc backup snapshots delete <repo-ref> <snapshot-id>
```

<a id="cli-local-backup-download"></a>
### 10.16 download

{{t:cli.commands.backup.download.description}}

```bash
rdc backup download [refs...] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <dir>` | {{t:cli.commands.backup.download.optionTo}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--all` | {{t:cli.commands.backup.download.optionAll}} | {{t:cli.docs.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cli.docs.optionLabels.no}} | - |
| `--include-forks` | {{t:cli.commands.backup.download.optionIncludeForks}} | {{t:cli.docs.optionLabels.no}} | - |
| `--bwlimit <rate>` | {{t:cli.commands.backup.download.optionBwlimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--checkpoint` | {{t:cli.commands.backup.download.optionCheckpoint}} | {{t:cli.docs.optionLabels.no}} | - |
| `--retries <n>` | {{t:cli.commands.backup.download.optionRetries}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-verify` | {{t:cli.commands.backup.download.optionSkipVerify}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-space-check` | {{t:cli.commands.backup.download.optionSkipSpaceCheck}} | {{t:cli.docs.optionLabels.no}} | - |
| `--store` | {{t:cli.commands.backup.download.optionStore}} | {{t:cli.docs.optionLabels.no}} | - |
| `--at <time|snapshot>` | {{t:cli.commands.backup.download.optionAt}} | {{t:cli.docs.optionLabels.no}} | - |
| `--from <storeId>` | {{t:cli.commands.backup.download.optionFrom}} | {{t:cli.docs.optionLabels.no}} | - |
| `--update [file]` | {{t:cli.commands.backup.download.optionUpdate}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-backup-upload"></a>
### 10.17 upload

{{t:cli.commands.backup.upload.description}}

```bash
rdc backup upload <image-file> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <machine>` | {{t:cli.commands.backup.upload.optionTo}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--as <name>` | {{t:cli.commands.backup.upload.optionAs}} | {{t:cli.docs.optionLabels.no}} | - |
| `--datastore <name>` | {{t:cli.commands.backup.upload.optionDatastore}} | {{t:cli.docs.optionLabels.no}} | - |
| `--from-repo <name>` | {{t:cli.commands.backup.upload.optionFromRepo}} | {{t:cli.docs.optionLabels.no}} | - |
| `--bwlimit <rate>` | {{t:cli.commands.backup.download.optionBwlimit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--retries <n>` | {{t:cli.commands.backup.download.optionRetries}} | {{t:cli.docs.optionLabels.no}} | - |
| `--up` | {{t:cli.commands.backup.upload.optionUp}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-verify` | {{t:cli.commands.backup.upload.optionSkipVerify}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-backup-purge"></a>
### 10.18 purge

{{t:cli.commands.backup.purge.description}}

```bash
rdc backup purge [repo-ref] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--lineage <guid>` | {{t:cli.commands.backup.purge.optionLineage}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cancel` | {{t:cli.commands.backup.purge.optionCancel}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-backup-check"></a>
### 10.19 check

{{t:cli.commands.backup.check.description}}

```bash
rdc backup check <repo-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--path <file>` | {{t:cli.commands.backup.check.optionPath}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-check-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- can the backup be opened
- test that a snapshot is restorable
- prove the backup passphrase works
- check a stored snapshot
- verify this backup can be restored

**{{t:cli.docs.cardLabels.for}}**

- can the backup be opened
- test that a snapshot is restorable


<a id="cli-local-backup-repair"></a>
### 10.20 repair

{{t:cli.commands.backup.repair.description}}

```bash
rdc backup repair <repo-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.backup.repair.optionDryRun}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-repair-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- the backup store lost data
- repair a damaged backup
- re-upload missing backup data
- fix corrupted data in the backup store
- backup verify found damage, repair it

**{{t:cli.docs.cardLabels.for}}**

- the backup store lost data
- repair a damaged backup


<a id="cli-local-backup-toc-key"></a>
### 10.21 toc-key

{{t:cli.commands.backup.tocKey.description}}

<a id="cli-local-backup-toc-key-sync"></a>
#### sync

{{t:cli.commands.backup.tocKey.sync.description}}

```bash
rdc backup toc-key sync <repo-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--replace` | {{t:cli.commands.backup.tocKey.sync.optionReplace}} | {{t:cli.docs.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.commands.backup.tocKey.sync.optionDryRun}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-backup-toc-key-sync-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- install the listing key
- sync the table of contents key
- backup browse cannot list files, fix the key
- replace the repo listing key
- push the toc key to the machine

**{{t:cli.docs.cardLabels.for}}**

- install the listing key
- sync the table of contents key


<a id="cli-local-backup-churn"></a>
### 10.22 churn

{{t:cli.commands.backup.churn.description}}

```bash
rdc backup churn <repo-ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--samples <n>` | {{t:cli.commands.backup.churn.optionSamples}} | {{t:cli.docs.optionLabels.no}} | - |
| `--interval <duration>` | {{t:cli.commands.backup.churn.optionInterval}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-backup-immutability"></a>
### 10.23 immutability

{{t:cli.commands.backup.immutability.description}}

<a id="cli-local-backup-immutability-show"></a>
#### show

{{t:cli.commands.backup.immutability.show.description}}

```bash
rdc backup immutability show
```
<a id="cli-local-backup-immutability-show-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- how long before a backup delete takes effect
- show the immutability window
- what is the delayed delete period
- is the backup protected from deletion
- show backup deletion delay

**{{t:cli.docs.cardLabels.for}}**

- how long before a backup delete takes effect
- show the immutability window


<a id="cli-local-backup-immutability-set"></a>
#### set

{{t:cli.commands.backup.immutability.set.description}}

```bash
rdc backup immutability set <days>
```

<a id="cli-local-backup-undelete"></a>
### 10.24 undelete

{{t:cli.commands.backup.undelete.description}}

```bash
rdc backup undelete <snapshot-id>
```
<a id="cli-local-backup-undelete-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- undo a snapshot delete
- a snapshot was deleted by mistake
- cancel a pending backup deletion
- recover a snapshot marked for deletion
- stop the delayed delete

**{{t:cli.docs.cardLabels.for}}**

- undo a snapshot delete
- a snapshot was deleted by mistake


---

<a id="cli-local-group-vscode"></a>
## 11. {{t:cli.docs.sectionTitles.vscode}}

{{t:cli.commands.vscode.description}}

<a id="cli-local-vscode-connect"></a>
### 11.1 connect

{{t:cli.commands.vscode.connect.description}}

```bash
rdc vscode connect <target> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-f, --folder <path>` | {{t:cli.options.folder}} | {{t:cli.docs.optionLabels.no}} | - |
| `--url-only` | {{t:cli.options.urlOnly}} | {{t:cli.docs.optionLabels.no}} | - |
| `-n, --new-window` | {{t:cli.options.newWindow}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-env-setup` | {{t:cli.options.skipEnvSetup}} | {{t:cli.docs.optionLabels.no}} | - |
| `--insiders` | {{t:cli.options.insiders}} | {{t:cli.docs.optionLabels.no}} | - |
| `--browser` | {{t:cli.options.vscodeBrowser}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-open` | {{t:cli.options.vscodeNoOpen}} | {{t:cli.docs.optionLabels.no}} | - |
| `--local <port>` | {{t:cli.commands.repo.tunnel.localOption}} | {{t:cli.docs.optionLabels.no}} | - |
| `--server-provider <id>` | {{t:cli.options.vscodeServerProvider}} | {{t:cli.docs.optionLabels.no}} | - |
| `--server-archive <file>` | {{t:cli.options.vscodeServerArchive}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-vscode-list"></a>
### 11.2 list

{{t:cli.commands.vscode.list.description}}

```bash
rdc vscode list
```

<a id="cli-local-vscode-cleanup"></a>
### 11.3 cleanup

{{t:cli.commands.vscode.cleanup.description}}

```bash
rdc vscode cleanup [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--all` | {{t:cli.options.cleanupAll}} | {{t:cli.docs.optionLabels.no}} | - |
| `-c, --connection <name>` | {{t:cli.options.connectionName}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-vscode-check"></a>
### 11.4 check

{{t:cli.commands.vscode.check.description}}

```bash
rdc vscode check [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--insiders` | {{t:cli.options.insiders}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-vscode-serve"></a>
### 11.5 serve

{{t:cli.commands.vscode.serve.description}}

<a id="cli-local-vscode-serve-status"></a>
#### status

{{t:cli.commands.vscode.serve.status.description}}

```bash
rdc vscode serve status <target> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--server-provider <id>` | {{t:cli.options.vscodeServerProvider}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-vscode-serve-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- is vscode running
- vscode server status
- check the browser editor
- is the editor server up
- show vscode status

**{{t:cli.docs.cardLabels.for}}**

- is vscode running
- vscode server status


<a id="cli-local-vscode-serve-stop"></a>
#### stop

{{t:cli.commands.vscode.serve.stop.description}}

```bash
rdc vscode serve stop <target> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--server-provider <id>` | {{t:cli.options.vscodeServerProvider}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-vscode-serve-stop-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- stop vscode
- shut down the browser editor
- turn off the vscode server
- stop serving the editor
- end the editor session

**{{t:cli.docs.cardLabels.for}}**

- stop vscode
- shut down the browser editor


<a id="cli-local-vscode-expose"></a>
### 11.6 expose

{{t:cli.commands.vscode.expose.description}}

```bash
rdc vscode expose <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-vscode-expose-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- expose vscode
- open vscode in the browser
- publish the editor for a repo
- give vscode a public url
- share the editor

**{{t:cli.docs.cardLabels.for}}**

- expose vscode
- open vscode in the browser


<a id="cli-local-vscode-unexpose"></a>
### 11.7 unexpose

{{t:cli.commands.vscode.unexpose.description}}

```bash
rdc vscode unexpose <ref> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-vscode-unexpose-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- unexpose vscode
- remove the public editor
- stop sharing vscode
- take the editor offline
- hide vscode

**{{t:cli.docs.cardLabels.for}}**

- unexpose vscode
- remove the public editor


---

<a id="cli-local-group-term"></a>
## 12. {{t:cli.docs.sectionTitles.term}}

{{t:cli.commands.term.description}}

<a id="cli-local-term-connect"></a>
### 12.1 connect

{{t:cli.commands.term.connect.description}}

```bash
rdc term connect <target> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-c, --command <cmd>` | {{t:cli.options.command}} | {{t:cli.docs.optionLabels.no}} | - |
| `--external` | {{t:cli.options.external}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-shortcuts"></a>
## 13. {{t:cli.docs.sectionTitles.shortcuts}}

<a id="cli-local-shortcuts-run"></a>
### 13.1 run

{{t:cli.commands.shortcuts.run.description}}

```bash
rdc run
```

<a id="cli-local-shortcuts-trace"></a>
### 13.2 trace

{{t:cli.commands.shortcuts.trace.description}}

```bash
rdc trace
```

<a id="cli-local-shortcuts-cancel"></a>
### 13.3 cancel

{{t:cli.commands.shortcuts.cancel.description}}

```bash
rdc cancel
```

<a id="cli-local-shortcuts-retry"></a>
### 13.4 retry

{{t:cli.commands.shortcuts.retry.description}}

```bash
rdc retry
```

---

<a id="cli-local-group-auth"></a>
## 14. {{t:cli.docs.sectionTitles.auth}}

{{t:cli.commands.auth.description}}

<a id="cli-local-auth-status"></a>
### 14.1 status

{{t:cli.commands.auth.status.description}}

```bash
rdc auth status
```

<a id="cli-local-auth-login"></a>
### 14.2 login

{{t:cli.commands.auth.login.description}}

```bash
rdc auth login [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-t, --token <source>` | {{t:cli.options.apiToken}} | {{t:cli.docs.optionLabels.no}} | - |
| `--token-env <var>` | {{t:cli.commands.auth.login.optionTokenEnv}} | {{t:cli.docs.optionLabels.no}} | - |
| `--password-stdin` | {{t:cli.commands.auth.login.optionPasswordStdin}} | {{t:cli.docs.optionLabels.no}} | - |
| `--server <url>` | {{t:cli.options.serverUrl}} | {{t:cli.docs.optionLabels.no}} | - |
| `--org <id>` | {{t:cli.commands.auth.login.optionOrg}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-auth-register"></a>
### 14.3 register

{{t:cli.commands.auth.register.description}}

```bash
rdc auth register [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--email <address>` | {{t:cli.commands.auth.register.optionEmail}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--server <url>` | {{t:cli.options.serverUrl}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-auth-logout"></a>
### 14.4 logout

{{t:cli.commands.auth.logout.description}}

```bash
rdc auth logout
```

<a id="cli-local-auth-token"></a>
### 14.5 token

{{t:cli.commands.auth.token.description}}

```bash
rdc auth token [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--json` | {{t:cli.commands.auth.token.jsonOption}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-plan"></a>
## 15. {{t:cli.docs.sectionTitles.plan}}

{{t:cli.commands.plan.description}}

<a id="cli-local-plan-status"></a>
### 15.1 status

{{t:cli.commands.plan.status.description}}

```bash
rdc plan status [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cli.docs.optionLabels.no}} | - |
| `--all` | {{t:cli.commands.plan.status.optionAll}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-plan-status-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show the plan
- what is the subscription
- license state of a machine
- is this machine licensed
- plan and license status

**{{t:cli.docs.cardLabels.for}}**

- show the plan
- what is the subscription


<a id="cli-local-plan-refresh"></a>
### 15.2 refresh

{{t:cli.commands.plan.refresh.description}}

```bash
rdc plan refresh [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cli.docs.optionLabels.no}} | - |
| `--repo <ref>` | {{t:cli.options.repoRef}} | {{t:cli.docs.optionLabels.no}} | - |
| `--adopt-origin` | {{t:cli.commands.plan.refresh.adoptOrigin}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-plan-refresh-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- refresh the license
- update licenses
- renew the plan licenses
- sync licenses from the account
- the license looks old

**{{t:cli.docs.cardLabels.for}}**

- refresh the license
- update licenses


<a id="cli-local-plan-redeem"></a>
### 15.3 redeem

{{t:cli.commands.plan.redeem.description}}

```bash
rdc plan redeem <code>
```

<a id="cli-local-plan-retire"></a>
### 15.4 retire

{{t:cli.commands.plan.retire.description}}

```bash
rdc plan retire [guid] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.commands.plan.retire.optionForce}} | {{t:cli.docs.optionLabels.no}} | - |
| `--expired` | {{t:cli.commands.plan.retire.optionExpired}} | {{t:cli.docs.optionLabels.no}} | - |
| `--apply` | {{t:cli.commands.plan.retire.optionApply}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-plan-upgrade"></a>
### 15.5 upgrade

{{t:cli.commands.plan.upgrade.description}}

```bash
rdc plan upgrade [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--no-open` | {{t:cli.commands.plan.upgrade.optionNoOpen}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-plan-machines"></a>
### 15.6 machines

{{t:cli.commands.plan.machines.description}}

<a id="cli-local-plan-machines-list"></a>
#### list

{{t:cli.commands.plan.machines.list.description}}

```bash
rdc plan machines list
```

<a id="cli-local-plan-machines-remove"></a>
#### remove

{{t:cli.commands.plan.machines.remove.description}}

```bash
rdc plan machines remove <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-plan-machines-undo"></a>
#### undo

{{t:cli.commands.plan.machines.undo.description}}

```bash
rdc plan machines undo <machine>
```

<a id="cli-local-plan-machines-extra"></a>
#### extra

{{t:cli.commands.plan.machines.extra.description}}

```bash
rdc plan machines extra <machine> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--off` | {{t:cli.commands.plan.machines.extra.optionOff}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-notices"></a>
## 16. {{t:cli.docs.sectionTitles.notices}}

{{t:cli.commands.notices.description}}

<a id="cli-local-notices"></a>
```bash
rdc notices [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--all` | {{t:cli.commands.subscription.notices.optionAll}} | {{t:cli.docs.optionLabels.no}} | - |
| `--unread` | {{t:cli.commands.subscription.notices.optionUnread}} | {{t:cli.docs.optionLabels.no}} | - |
| `--mark-read` | {{t:cli.commands.subscription.notices.optionMarkRead}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-vault"></a>
## 17. {{t:cli.docs.sectionTitles.vault}}

{{t:cli.commands.vault.description}}

<a id="cli-local-vault-enable"></a>
### 17.1 enable

{{t:cli.commands.vault.enable.description}}

```bash
rdc vault enable [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--machine-secret <id>` | {{t:cli.commands.vault.enable.optionMachineSecret}} | {{t:cli.docs.optionLabels.no}} | - |
| `--api-url <url>` | {{t:cli.options.serverUrl}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.vault.enable.optionForce}} | {{t:cli.docs.optionLabels.no}} | - |
| `--reseal` | {{t:cli.commands.vault.enable.optionReseal}} | {{t:cli.docs.optionLabels.no}} | - |
| `--config-id <id>` | {{t:cli.commands.vault.enable.optionConfigId}} | {{t:cli.docs.optionLabels.no}} | - |
| `--name <name>` | {{t:cli.commands.vault.enable.optionName}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-vault-disable"></a>
### 17.2 disable

{{t:cli.commands.vault.disable.description}}

```bash
rdc vault disable [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--local` | {{t:cli.commands.vault.disable.optionLocal}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-vault-status"></a>
### 17.3 status

{{t:cli.commands.vault.status.description}}

```bash
rdc vault status
```

<a id="cli-local-vault-refresh"></a>
### 17.4 refresh

{{t:cli.commands.vault.refresh.description}}

```bash
rdc vault refresh
```

<a id="cli-local-vault-versions"></a>
### 17.5 versions

{{t:cli.commands.vault.versions.description}}

```bash
rdc vault versions [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--explain` | {{t:cli.commands.vault.versions.optionExplain}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-vault-restore"></a>
### 17.6 restore

{{t:cli.commands.vault.restore.description}}

```bash
rdc vault restore <version> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-vault-rotate-key"></a>
### 17.7 rotate-key

{{t:cli.commands.vault.rotateKey.description}}

```bash
rdc vault rotate-key [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--api-url <url>` | {{t:cli.options.serverUrl}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-provider"></a>
## 18. {{t:cli.docs.sectionTitles.provider}}

{{t:cli.commands.provider.description}}

<a id="cli-local-provider-add"></a>
### 18.1 add

{{t:cli.commands.provider.add.description}}

```bash
rdc provider add <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--provider <source>` | {{t:cli.commands.provider.add.optionProvider}} | {{t:cli.docs.optionLabels.no}} | - |
| `--source <source>` | {{t:cli.commands.provider.add.optionSource}} | {{t:cli.docs.optionLabels.no}} | - |
| `--token-env <var>` | {{t:cli.commands.provider.add.optionTokenEnv}} | {{t:cli.docs.optionLabels.no}} | - |
| `--region <region>` | {{t:cli.commands.provider.add.optionRegion}} | {{t:cli.docs.optionLabels.no}} | - |
| `--type <type>` | {{t:cli.commands.provider.add.optionInstanceType}} | {{t:cli.docs.optionLabels.no}} | - |
| `--image <image>` | {{t:cli.commands.provider.add.optionImage}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ssh-user <user>` | {{t:cli.commands.provider.add.optionSshUser}} | {{t:cli.docs.optionLabels.no}} | - |
| `--resource <type>` | {{t:cli.commands.provider.add.optionResource}} | {{t:cli.docs.optionLabels.no}} | - |
| `--label-attr <attr>` | {{t:cli.commands.provider.add.optionLabelAttr}} | {{t:cli.docs.optionLabels.no}} | - |
| `--region-attr <attr>` | {{t:cli.commands.provider.add.optionRegionAttr}} | {{t:cli.docs.optionLabels.no}} | - |
| `--size-attr <attr>` | {{t:cli.commands.provider.add.optionSizeAttr}} | {{t:cli.docs.optionLabels.no}} | - |
| `--image-attr <attr>` | {{t:cli.commands.provider.add.optionImageAttr}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ipv4-output <attr>` | {{t:cli.commands.provider.add.optionIpv4Output}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ipv6-output <attr>` | {{t:cli.commands.provider.add.optionIpv6Output}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ssh-key-attr <attr>` | {{t:cli.commands.provider.add.optionSshKeyAttr}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ssh-key-format <format>` | {{t:cli.commands.provider.add.optionSshKeyFormat}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ssh-key-resource <type>` | {{t:cli.commands.provider.add.optionSshKeyResource}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-provider-add-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- add a cloud provider
- connect a provider
- register a cloud account
- configure a provider
- set up a provider for provisioning

**{{t:cli.docs.cardLabels.for}}**

- add a cloud provider
- connect a provider


<a id="cli-local-provider-list"></a>
### 18.2 list

{{t:cli.commands.provider.list.description}}

```bash
rdc provider list
```
<a id="cli-local-provider-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- list providers
- which cloud providers are configured
- show the providers
- what providers exist
- configured cloud accounts

**{{t:cli.docs.cardLabels.for}}**

- list providers
- which cloud providers are configured


<a id="cli-local-provider-remove"></a>
### 18.3 remove

{{t:cli.commands.provider.remove.description}}

```bash
rdc provider remove <name>
```
<a id="cli-local-provider-remove-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- remove a cloud provider
- delete a provider
- forget a provider
- disconnect a cloud account
- drop a provider config

**{{t:cli.docs.cardLabels.for}}**

- remove a cloud provider
- delete a provider


---

<a id="cli-local-group-server"></a>
## 19. {{t:cli.docs.sectionTitles.server}}

{{t:cli.commands.server.description}}

<a id="cli-local-server-install"></a>
### 19.1 install

{{t:cli.commands.server.install.description}}

```bash
rdc server install [machine] [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--ip <address>` | {{t:cli.commands.server.install.optionIp}} | {{t:cli.docs.optionLabels.no}} | - |
| `--user <name>` | {{t:cli.commands.server.install.optionUser}} | {{t:cli.docs.optionLabels.no}} | - |
| `--port <port>` | {{t:cli.commands.server.install.optionPort}} | {{t:cli.docs.optionLabels.no}} | - |
| `--name <name>` | {{t:cli.commands.server.install.optionName}} | {{t:cli.docs.optionLabels.no}} | - |
| `--domain <host>` | {{t:cli.commands.server.install.optionDomain}} | {{t:cli.docs.optionLabels.no}} | - |
| `--store-domain <host>` | {{t:cli.commands.server.install.optionStoreDomain}} | {{t:cli.docs.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.server.install.optionRepo}} | {{t:cli.docs.optionLabels.no}} | - |
| `--size <size>` | {{t:cli.commands.server.install.optionSize}} | {{t:cli.docs.optionLabels.no}} | - |
| `--owner <email>` | {{t:cli.commands.server.install.optionOwner}} | {{t:cli.docs.optionLabels.no}} | - |
| `--tls <method>` | {{t:cli.commands.server.install.optionTls}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cf-token <token>` | {{t:cli.commands.server.install.optionCfToken}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cert-email <email>` | {{t:cli.commands.server.install.optionCertEmail}} | {{t:cli.docs.optionLabels.no}} | - |
| `--tls-cert <file>` | {{t:cli.commands.server.install.optionTlsCert}} | {{t:cli.docs.optionLabels.no}} | - |
| `--tls-key <file>` | {{t:cli.commands.server.install.optionTlsKey}} | {{t:cli.docs.optionLabels.no}} | - |
| `--tls-ca <file>` | {{t:cli.commands.server.install.optionTlsCa}} | {{t:cli.docs.optionLabels.no}} | - |
| `--licence <mode>` | {{t:cli.commands.server.install.optionLicence}} | {{t:cli.docs.optionLabels.no}} | - |
| `--cert <file>` | {{t:cli.commands.server.install.optionCert}} | {{t:cli.docs.optionLabels.no}} | - |
| `--image <ref>` | {{t:cli.commands.server.install.optionImage}} | {{t:cli.docs.optionLabels.no}} | - |
| `--image-file <tar>` | {{t:cli.commands.server.install.optionImageFile}} | {{t:cli.docs.optionLabels.no}} | - |
| `--local-image` | {{t:cli.commands.server.install.optionLocalImage}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-dns-wait` | {{t:cli.commands.server.install.optionNoDnsWait}} | {{t:cli.docs.optionLabels.no}} | - |
| `--offline` | {{t:cli.commands.server.install.optionOffline}} | {{t:cli.docs.optionLabels.no}} | - |
| `--bundle <dir>` | {{t:cli.commands.server.install.optionBundle}} | {{t:cli.docs.optionLabels.no}} | - |
| `--signer <fingerprint>` | {{t:cli.commands.server.install.optionSigner}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ai <choice>` | {{t:cli.commands.server.install.optionAi}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ai-slots <n>` | {{t:cli.commands.server.install.optionAiSlots}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ai-ctx <tokens>` | {{t:cli.commands.server.install.optionAiCtx}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ai-kv <type>` | {{t:cli.commands.server.install.optionAiKv}} | {{t:cli.docs.optionLabels.no}} | - |
| `--bws-project <id>` | {{t:cli.commands.server.install.optionBwsProject}} | {{t:cli.docs.optionLabels.no}} | - |
| `--rotate` | {{t:cli.commands.server.install.optionRotate}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.commands.server.install.optionYes}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-server-status"></a>
### 19.2 status

{{t:cli.commands.server.status.description}}

```bash
rdc server status <domain> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.server.optionMachine}} | {{t:cli.docs.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.server.optionRepo}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-server-backup"></a>
### 19.3 backup

{{t:cli.commands.server.backup.description}}

```bash
rdc server backup <domain> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--out <file>` | {{t:cli.commands.server.backup.optionOut}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.options.forceOutput}} | {{t:cli.docs.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.server.optionMachine}} | {{t:cli.docs.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.server.optionRepo}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-server-upgrade"></a>
### 19.4 upgrade

{{t:cli.commands.server.upgrade.description}}

```bash
rdc server upgrade <domain> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--image <ref>` | {{t:cli.commands.server.install.optionImage}} | {{t:cli.docs.optionLabels.no}} | - |
| `--image-file <tar>` | {{t:cli.commands.server.install.optionImageFile}} | {{t:cli.docs.optionLabels.no}} | - |
| `--local-image` | {{t:cli.commands.server.install.optionLocalImage}} | {{t:cli.docs.optionLabels.no}} | - |
| `--bundle <dir>` | {{t:cli.commands.server.upgrade.optionBundle}} | {{t:cli.docs.optionLabels.no}} | - |
| `--signer <fingerprint>` | {{t:cli.commands.server.install.optionSigner}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.server.upgrade.optionForce}} | {{t:cli.docs.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.commands.server.install.optionYes}} | {{t:cli.docs.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.server.optionMachine}} | {{t:cli.docs.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.server.optionRepo}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-server-bundle"></a>
### 19.5 bundle

{{t:cli.commands.server.bundle.description}}

```bash
rdc server bundle [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--out <dir>` | {{t:cli.commands.server.bundle.optionOut}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--arch <arch>` | {{t:cli.commands.server.bundle.optionArch}} | {{t:cli.docs.optionLabels.no}} | `amd64` |
| `--tag <tag>` | {{t:cli.commands.server.bundle.optionTag}} | {{t:cli.docs.optionLabels.no}} | - |
| `--image <ref>` | {{t:cli.commands.server.bundle.optionImage}} | {{t:cli.docs.optionLabels.no}} | - |
| `--with-cli <platforms>` | {{t:cli.commands.server.bundle.optionWithCli}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-models` | {{t:cli.commands.server.bundle.optionNoModels}} | {{t:cli.docs.optionLabels.no}} | - |
| `--no-ai` | {{t:cli.commands.server.bundle.optionNoAi}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ai-model <id:quant>` | {{t:cli.commands.server.bundle.optionAiModel}} | {{t:cli.docs.optionLabels.no}} | - |
| `--ai-for-vram <GB>` | {{t:cli.commands.server.bundle.optionAiForVram}} | {{t:cli.docs.optionLabels.no}} | - |
| `--force` | {{t:cli.options.forceOutput}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-server-cert"></a>
### 19.6 cert

{{t:cli.commands.server.cert.description}}

<a id="cli-local-server-cert-apply"></a>
#### apply

{{t:cli.commands.server.licence.description}}

```bash
rdc server cert apply <domain> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--cert <file>` | {{t:cli.commands.server.install.optionCert}} | {{t:cli.docs.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.server.optionMachine}} | {{t:cli.docs.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.server.optionRepo}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-server-cert-mint"></a>
#### mint

{{t:cli.commands.server.licence.mint.description}}

```bash
rdc server cert mint [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--request <file>` | {{t:cli.commands.server.licence.mint.optionRequest}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--out <file>` | {{t:cli.commands.server.licence.mint.optionOut}} | {{t:cli.docs.optionLabels.yes}} | - |
| `--force` | {{t:cli.options.forceOutput}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-update"></a>
## 20. {{t:cli.docs.sectionTitles.update}}

{{t:cli.commands.update.description}}

<a id="cli-local-update"></a>
```bash
rdc update [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.commands.update.force}} | {{t:cli.docs.optionLabels.no}} | - |
| `--check-only` | {{t:cli.commands.update.checkOnly}} | {{t:cli.docs.optionLabels.no}} | - |
| `--rollback` | {{t:cli.commands.update.rollback}} | {{t:cli.docs.optionLabels.no}} | - |
| `--status` | {{t:cli.commands.update.statusDescription}} | {{t:cli.docs.optionLabels.no}} | - |
| `--channel <channel>` | {{t:cli.commands.update.channelDescription}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-preview"></a>
## 21. {{t:cli.docs.sectionTitles.preview}}

{{t:cli.commands.preview.description}}

<a id="cli-local-preview-use"></a>
### 21.1 use

{{t:cli.commands.preview.use.description}}

```bash
rdc preview use <name> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--accept-format-change` | {{t:cli.commands.preview.use.acceptFormatChange}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-preview-leave"></a>
### 21.2 leave

{{t:cli.commands.preview.leave.description}}

```bash
rdc preview leave [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--machine <name>` | {{t:cli.commands.preview.leave.machine}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-preview-status"></a>
### 21.3 status

{{t:cli.commands.preview.status.description}}

```bash
rdc preview status
```

---

<a id="cli-local-group-legal"></a>
## 22. {{t:cli.docs.sectionTitles.legal}}

{{t:cli.commands.legal.groupDescription}}

<a id="cli-local-legal-terms"></a>
### 22.1 terms

{{t:cli.commands.legal.description}}

```bash
rdc legal terms [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--json` | {{t:cli.options.json}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-legal-terms-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show the terms
- which terms were accepted
- what is the terms version
- show legal documents
- terms of service acceptance

**{{t:cli.docs.cardLabels.for}}**

- show the terms
- which terms were accepted


<a id="cli-local-legal-credits"></a>
### 22.2 credits

{{t:cli.commands.credits.description}}

```bash
rdc legal credits [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--licenses` | {{t:cli.options.licenses}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-legal-credits-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show third party licenses
- what open source is used
- show attributions
- license compliance info
- credits for dependencies

**{{t:cli.docs.cardLabels.for}}**

- show third party licenses
- what open source is used


---

<a id="cli-local-group-version"></a>
## 23. {{t:cli.docs.sectionTitles.version}}

{{t:cli.commands.version.description}}

<a id="cli-local-version"></a>
```bash
rdc version [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--json` | {{t:cli.options.json}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-doctor"></a>
## 24. {{t:cli.docs.sectionTitles.doctor}}

{{t:cli.commands.doctor.description}}

<a id="cli-local-doctor"></a>
```bash
rdc doctor
```

---

<a id="cli-local-group-advisory"></a>
## 25. {{t:cli.docs.sectionTitles.advisory}}

{{t:cli.commands.advisory.description}}

<a id="cli-local-advisory-list"></a>
### 25.1 list

{{t:cli.commands.advisory.list.description}}

```bash
rdc advisory list
```
<a id="cli-local-advisory-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- what advisories are there
- list security advisories
- show all curated advisories
- are there any known advisories
- which advisories exist

**{{t:cli.docs.cardLabels.for}}**

- what advisories are there
- list security advisories


<a id="cli-local-advisory-show"></a>
### 25.2 show

{{t:cli.commands.advisory.show.description}}

```bash
rdc advisory show <advisory-id>
```
<a id="cli-local-advisory-show-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show this advisory
- what does advisory say
- explain one advisory
- read the advisory details
- what is the fix for this advisory

**{{t:cli.docs.cardLabels.for}}**

- show this advisory
- what does advisory say


<a id="cli-local-advisory-check"></a>
### 25.3 check

{{t:cli.commands.advisory.check.description}}

```bash
rdc advisory check <advisory-id> [repo-ref...]
```
<a id="cli-local-advisory-check-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- is this setup affected by this advisory
- check the repos against an advisory
- is any repository vulnerable to this advisory
- scan repositories for an advisory
- which of the repos does this advisory hit

**{{t:cli.docs.cardLabels.for}}**

- is this setup affected by this advisory
- check the repos against an advisory


<a id="cli-local-advisory-import"></a>
### 25.4 import

{{t:cli.commands.advisory.import.description}}

```bash
rdc advisory import <file>
```

---

<a id="cli-local-group-stack"></a>
## 26. {{t:cli.docs.sectionTitles.stack}}

{{t:cli.commands.stack.description}}

<a id="cli-local-stack-propose"></a>
### 26.1 propose

{{t:cli.commands.stack.propose.description}}

```bash
rdc stack propose <repo-ref>
```
<a id="cli-local-stack-propose-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- propose stack labels
- suggest labels for the containers
- label the stack
- what stack labels fit this repo
- generate stack labels

**{{t:cli.docs.cardLabels.for}}**

- propose stack labels
- suggest labels for the containers


---

<a id="cli-local-group-feedback"></a>
## 27. {{t:cli.docs.sectionTitles.feedback}}

{{t:cli.commands.feedback.description}}

<a id="cli-local-feedback-list"></a>
### 27.1 list

{{t:cli.commands.feedback.list.description}}

```bash
rdc feedback list [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--status <list>` | {{t:cli.commands.feedback.list.optionStatus}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-feedback-list-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- list the feedback reports
- what feedback was sent
- show feedback status
- which reports are open
- feedback history

**{{t:cli.docs.cardLabels.for}}**

- list the feedback reports
- what feedback was sent


<a id="cli-local-feedback-report"></a>
### 27.2 report

{{t:cli.commands.feedback.report.description}}

```bash
rdc feedback report [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--last` | {{t:cli.commands.feedback.report.optionLast}} | {{t:cli.docs.optionLabels.no}} | - |
| `--command <n>` | {{t:cli.commands.feedback.report.optionCommand}} | {{t:cli.docs.optionLabels.no}} | - |
| `--list-recent` | {{t:cli.commands.feedback.report.optionListRecent}} | {{t:cli.docs.optionLabels.no}} | - |
| `--kind <kind>` | {{t:cli.commands.feedback.report.optionKind}} | {{t:cli.docs.optionLabels.no}} | - |
| `--message <text>` | {{t:cli.commands.feedback.report.optionMessage}} | {{t:cli.docs.optionLabels.no}} | - |

<a id="cli-local-feedback-report-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- send feedback
- report a problem
- file a bug report
- tell the team about an issue
- submit a feedback report

**{{t:cli.docs.cardLabels.for}}**

- send feedback
- report a problem


<a id="cli-local-feedback-show"></a>
### 27.3 show

{{t:cli.commands.feedback.show.description}}

```bash
rdc feedback show <id>
```
<a id="cli-local-feedback-show-card"></a>

**{{t:cli.docs.cardLabels.questions}}**

- show a feedback report
- read one report
- what did the report say
- open a feedback report
- details of a feedback report

**{{t:cli.docs.cardLabels.for}}**

- show a feedback report
- read one report


---

<a id="cli-local-group-tools"></a>
## 28. {{t:cli.docs.sectionTitles.tools}}

{{t:cli.commands.tools.description}}

<a id="cli-local-tools-install"></a>
### 28.1 install

{{t:cli.commands.tools.install.description}}

```bash
rdc tools install <tool> [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.commands.tools.install.optionForce}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-tools-list"></a>
### 28.2 list

{{t:cli.commands.tools.list.description}}

```bash
rdc tools list
```

---

<a id="cli-local-group-ops"></a>
## 29. {{t:cli.docs.sectionTitles.ops}}

{{t:cli.commands.ops.description}}

<a id="cli-local-ops-up"></a>
### 29.1 up

{{t:cli.commands.ops.up.description}}

```bash
rdc ops up [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.options.opsForce}} | {{t:cli.docs.optionLabels.no}} | - |
| `--parallel` | {{t:cli.options.opsParallel}} | {{t:cli.docs.optionLabels.no}} | - |
| `--basic` | {{t:cli.options.opsBasic}} | {{t:cli.docs.optionLabels.no}} | - |
| `--lite` | {{t:cli.options.opsLite}} | {{t:cli.docs.optionLabels.no}} | - |
| `--skip-orchestration` | {{t:cli.options.opsSkipOrchestration}} | {{t:cli.docs.optionLabels.no}} | - |
| `--backend <backend>` | {{t:cli.options.opsBackend}} | {{t:cli.docs.optionLabels.no}} | - |
| `--os <name>` | {{t:cli.options.opsOS}} | {{t:cli.docs.optionLabels.no}} | - |
| `--windows <ids>` | {{t:cli.options.opsWindows}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-ops-down"></a>
### 29.2 down

{{t:cli.commands.ops.down.description}}

```bash
rdc ops down [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--backend <backend>` | {{t:cli.options.opsBackend}} | {{t:cli.docs.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-ops-status"></a>
### 29.3 status

{{t:cli.commands.ops.status.description}}

```bash
rdc ops status [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--backend <backend>` | {{t:cli.options.opsBackend}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-ops-ssh"></a>
### 29.4 ssh

{{t:cli.commands.ops.ssh.description}}

```bash
rdc ops ssh [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--vm-id <id>` | {{t:cli.options.vmId}} | {{t:cli.docs.optionLabels.yes}} | - |
| `-c, --command <cmd>` | {{t:cli.options.command}} | {{t:cli.docs.optionLabels.no}} | - |
| `--backend <backend>` | {{t:cli.options.opsBackend}} | {{t:cli.docs.optionLabels.no}} | - |
| `--user <user>` | {{t:cli.options.opsSSHUser}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-ops-setup"></a>
### 29.5 setup

{{t:cli.commands.ops.setup.description}}

```bash
rdc ops setup [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cli.docs.optionLabels.no}} | - |


<a id="cli-local-ops-check"></a>
### 29.6 check

{{t:cli.commands.ops.check.description}}

```bash
rdc ops check
```

---

<a id="cli-local-group-serve"></a>
## 30. {{t:cli.docs.sectionTitles.serve}}

{{t:cli.commands.serve.description}}

<a id="cli-local-serve"></a>
```bash
rdc serve [options]
```

| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-p, --port <port>` | {{t:cli.commands.serve.optionPort}} | {{t:cli.docs.optionLabels.no}} | `8080` |
| `--host <host>` | {{t:cli.commands.serve.optionHost}} | {{t:cli.docs.optionLabels.no}} | - |
| `--tls-cert <path>` | {{t:cli.commands.serve.optionTlsCert}} | {{t:cli.docs.optionLabels.no}} | - |
| `--tls-key <path>` | {{t:cli.commands.serve.optionTlsKey}} | {{t:cli.docs.optionLabels.no}} | - |
| `--mode <mode>` | {{t:cli.commands.serve.optionMode}} | {{t:cli.docs.optionLabels.no}} | `daemon` |
| `--machine-key-init` | {{t:cli.commands.serve.optionMachineKeyInit}} | {{t:cli.docs.optionLabels.no}} | - |
| `--machine-key <key-id>` | {{t:cli.commands.serve.optionMachineKey}} | {{t:cli.docs.optionLabels.no}} | - |


---

<a id="cli-local-group-completion"></a>
## 31. {{t:cli.docs.sectionTitles.completion}}

{{t:cli.commands.completion.description}}

<a id="cli-local-completion"></a>
```bash
rdc completion <shell>
```

---

## {{t:cli.docs.errors.heading}}

{{t:cli.docs.errors.intro}}

| {{t:cli.docs.tableHeaders.error}} | {{t:cli.docs.tableHeaders.meaning}} |
|-------|---------|
| {{t:cli.errors.authRequired}} | {{t:cli.docs.errors.meanings.authRequired}} |
| {{t:cli.errors.noActiveConfig}} | {{t:cli.docs.errors.meanings.noActiveConfig}} |
| {{t:cli.errors.permissionDenied}} | {{t:cli.docs.errors.meanings.permissionDenied}} |
| {{t:cli.errors.machineRequired}} | {{t:cli.docs.errors.meanings.machineRequired}} |
| {{t:cli.errors.regionRequired}} | {{t:cli.docs.errors.meanings.regionRequired}} |

---

## {{t:cli.docs.outputFormats.heading}}

{{t:cli.docs.outputFormats.text}}

```bash
rdc machine list --output json
rdc machine list --output yaml
rdc machine list --output csv
rdc machine list --output table   # default
```

{{t:cli.docs.outputFormats.closing}}
