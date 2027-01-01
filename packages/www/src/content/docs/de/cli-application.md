---
title: "CLI-Anwendung"
description: "Vollständige Anleitung zur Verwendung der Rediacc-Befehlszeilenschnittstelle für die Plattformverwaltung"
category: "Reference"
subcategory: commands
order: 2
language: de
generated: true
generatedFrom: packages/cli/src/i18n/locales/en/cli.json
sourceHash: "5cb86ebd591a4371"
---

<!-- THIS FILE IS AUTO-GENERATED. Do not edit manually. -->
<!-- To regenerate: npm run generate:cli-docs -w @rediacc/www -->

# {{t:cliReference.pageTitle}}

## {{t:cliReference.overview.heading}}

{{t:cliReference.overview.text}}

### {{t:cliReference.installation.heading}}

{{t:cliReference.installation.text}}

```bash
# macOS / Linux
curl -fsSL https://www.rediacc.com | sh

# Or use the packaged binary directly
./rdc --help
```

### {{t:cliReference.globalOptions.heading}}

{{t:cliReference.globalOptions.intro}}

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} |
|------|-------------|
| `--output` | {{t:cli.options.output}} |
| `--config` | {{t:cli.options.config}} |
| `--lang` | {{t:cli.options.lang}} |
| `--force` | {{t:cli.options.force}} |

---

<a id="cli-local-group-config"></a>
## 1. {{t:cliReference.sectionTitles.config}}

{{t:cli.commands.config.description}}

{{t:cliReference.supplements.config.afterDescription}}

<a id="cli-local-config-prune"></a>
### 1.1 prune

{{t:cli.commands.config.prune.description}}

```bash
rdc config prune [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.config.prune.dryRunOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--certs-only` | {{t:cli.commands.config.prune.certsOnlyOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--archives-only` | {{t:cli.commands.config.prune.archivesOnlyOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--refs-only` | {{t:cli.commands.config.prune.refsOnlyOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--purge-archived` | {{t:cli.commands.config.prune.purgeArchivedOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--kept-disks` | {{t:cli.commands.repo.admin.archive.purge.keptDisksOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--orphan-repos` | {{t:cli.commands.config.prune.orphanReposOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--gone-machine-repos` | {{t:cli.commands.config.prune.goneMachineReposOption}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-config-prune-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- clean up the config
- remove stale config entries
- prune the config file
- tidy leftovers in the config
- the config has junk in it

**{{t:cliReference.cardLabels.for}}**

- clean up the config
- remove stale config entries


<a id="cli-local-config-init"></a>
### 1.2 init

{{t:cli.commands.config.init.description}}

{{t:cliReference.supplements.config.init.afterDescription}}

```bash
rdc config init [name] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--ssh-key <path>` | {{t:cli.options.sshKey}} | {{t:cliReference.optionLabels.no}} | - |
| `--renet-path <path>` | {{t:cli.options.renetPath}} | {{t:cliReference.optionLabels.no}} | - |
| `--master-password <password>` | {{t:cli.commands.config.init.optionMasterPassword}} | {{t:cliReference.optionLabels.no}} | - |
| `--master-password-file <path>` | {{t:cli.commands.config.init.optionMasterPasswordFile}} | {{t:cliReference.optionLabels.no}} | - |
| `--server <url>` | {{t:cli.options.serverUrl}} | {{t:cliReference.optionLabels.no}} | - |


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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--reveal` | {{t:cli.commands.config.show.optionReveal}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-config-show-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show the config
- what config is in use
- display the current settings
- print the configuration
- what are the defaults

**{{t:cliReference.cardLabels.for}}**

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

**{{t:cliReference.cardLabels.questions}}**

- set a default
- change the default datastore size
- set the default language
- set the prune grace days
- configure a default value

**{{t:cliReference.cardLabels.for}}**

- set a default
- change the default datastore size


<a id="cli-local-config-clear"></a>
### 1.8 clear

{{t:cli.commands.config.clear.description}}

```bash
rdc config clear [key]
```
<a id="cli-local-config-clear-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- reset the defaults
- clear a default value
- forget the default language
- remove all config defaults
- unset a default

**{{t:cliReference.cardLabels.for}}**

- reset the defaults
- clear a default value


<a id="cli-local-config-recover"></a>
### 1.9 recover

{{t:cli.commands.config.recover.description}}

```bash
rdc config recover [name] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-config-ssh"></a>
### 1.10 ssh

{{t:cli.commands.config.ssh.description}}

<a id="cli-local-config-ssh-set"></a>
#### set

{{t:cli.commands.config.ssh.set.description}}

```bash
rdc config ssh set [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <path>` | {{t:cli.commands.config.ssh.set.optionKey}} | {{t:cliReference.optionLabels.yes}} | - |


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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--pointer <pointer>` | {{t:cli.commands.config.field.get.optionPointer}} | {{t:cliReference.optionLabels.yes}} | - |
| `--reveal` | {{t:cli.commands.config.field.get.optionReveal}} | {{t:cliReference.optionLabels.no}} | - |
| `--digest` | {{t:cli.commands.config.field.get.optionDigest}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-config-field-set"></a>
#### set

{{t:cli.commands.config.field.set.description}}

```bash
rdc config field set [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--pointer <pointer>` | {{t:cli.commands.config.field.get.optionPointer}} | {{t:cliReference.optionLabels.yes}} | - |
| `--new <value>` | {{t:cli.commands.config.field.set.optionNew}} | {{t:cliReference.optionLabels.yes}} | - |
| `--current <value>` | {{t:cli.commands.config.field.set.optionCurrent}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-config-field-set-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- set a config field
- write a value into the config
- change a config value by pointer
- update one field of the config
- edit the config at a path

**{{t:cliReference.cardLabels.for}}**

- set a config field
- write a value into the config


<a id="cli-local-config-field-unset"></a>
#### unset

{{t:cli.commands.config.field.unset.description}}

```bash
rdc config field unset [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--pointer <pointer>` | {{t:cli.commands.config.field.get.optionPointer}} | {{t:cliReference.optionLabels.yes}} | - |
| `--current <value>` | {{t:cli.commands.config.field.set.optionCurrent}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-config-field-unset-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- delete a config field
- remove a value from the config
- unset a config pointer
- erase one config field
- drop a value at a path

**{{t:cliReference.cardLabels.for}}**

- delete a config field
- remove a value from the config


<a id="cli-local-config-field-rotate"></a>
#### rotate

{{t:cli.commands.config.field.rotate.description}}

```bash
rdc config field rotate [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--pointer <pointer>` | {{t:cli.commands.config.field.rotate.optionPointer}} | {{t:cliReference.optionLabels.yes}} | - |
| `--new <value>` | {{t:cli.commands.config.field.rotate.optionNew}} | {{t:cliReference.optionLabels.yes}} | - |


<a id="cli-local-config-field-list"></a>
#### list

{{t:cli.commands.config.field.list.description}}

```bash
rdc config field list [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--sensitive` | {{t:cli.commands.config.field.list.optionSensitive}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-config-field-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- which config fields are sensitive
- list field policies
- show the encrypted fields
- what are the sensitivity pointers
- which values get encrypted

**{{t:cliReference.cardLabels.for}}**

- which config fields are sensitive
- list field policies


<a id="cli-local-config-edit"></a>
### 1.12 edit

{{t:cli.commands.config.edit.description}}

```bash
rdc config edit [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--reveal` | {{t:cli.commands.config.field.get.optionReveal}} | {{t:cliReference.optionLabels.no}} | - |
| `--dump` | {{t:cli.commands.config.edit.optionDump}} | {{t:cliReference.optionLabels.no}} | - |
| `--redacted` | {{t:cli.commands.config.edit.optionRedacted}} | {{t:cliReference.optionLabels.no}} | - |
| `--apply <file>` | {{t:cli.commands.config.edit.optionApply}} | {{t:cliReference.optionLabels.no}} | - |
| `--current-secrets <file>` | {{t:cli.commands.config.edit.optionCurrentSecrets}} | {{t:cliReference.optionLabels.no}} | - |
| `--editor <cmd>` | {{t:cli.commands.config.edit.optionEditor}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-config-audit"></a>
### 1.13 audit

{{t:cli.commands.config.audit.description}}

<a id="cli-local-config-audit-log"></a>
#### log

{{t:cli.commands.config.audit.log.description}}

```bash
rdc config audit log [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--since <spec>` | {{t:cli.commands.config.audit.log.optionSince}} | {{t:cliReference.optionLabels.no}} | - |
| `--path <glob>` | {{t:cli.commands.config.audit.log.optionPath}} | {{t:cliReference.optionLabels.no}} | - |
| `--actor <kind>` | {{t:cli.commands.config.audit.log.optionActor}} | {{t:cliReference.optionLabels.no}} | - |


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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--machine <m...>` | {{t:cli.commands.config.reconcile.optionMachine}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cliReference.optionLabels.no}} | - |
| `--accept-observed` | {{t:cli.commands.config.reconcile.optionAcceptObserved}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-config-reconcile-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- rebuild config state from the machines
- reconcile the config with reality
- the config disagrees with the machine
- resync runtime state
- fix drift between config and machines

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--public-key <key>` | {{t:cli.commands.config.access.add.optionPublicKey}} | {{t:cliReference.optionLabels.yes}} | - |
| `--hosted-executor` | {{t:cli.commands.config.access.optionHostedExecutor}} | {{t:cliReference.optionLabels.no}} | - |
| `--ipv4 <cidrs>` | {{t:cli.commands.config.access.optionIpv4}} | {{t:cliReference.optionLabels.no}} | - |
| `--ipv6 <cidrs>` | {{t:cli.commands.config.access.optionIpv6}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-restrict` | {{t:cli.commands.config.access.add.optionNoRestrict}} | {{t:cliReference.optionLabels.no}} | - |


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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--hosted-executor` | {{t:cli.commands.config.access.optionHostedExecutor}} | {{t:cliReference.optionLabels.no}} | - |
| `--ipv4 <cidrs>` | {{t:cli.commands.config.access.optionIpv4}} | {{t:cliReference.optionLabels.no}} | - |
| `--ipv6 <cidrs>` | {{t:cli.commands.config.access.optionIpv6}} | {{t:cliReference.optionLabels.no}} | - |
| `--clear` | {{t:cli.commands.config.access.ranges.optionClear}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-config-access-list"></a>
#### list

{{t:cli.commands.config.access.list.description}}

```bash
rdc config access list
```
<a id="cli-local-config-access-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- list access keys
- which access keys exist
- show config access keys
- who has access to this config
- show the keys on the config

**{{t:cliReference.cardLabels.for}}**

- list access keys
- which access keys exist


<a id="cli-local-config-import-machine"></a>
### 1.16 import-machine

{{t:cli.commands.config.importMachine.description}}

```bash
rdc config import-machine <machine> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--from <config>` | {{t:cli.commands.config.importMachine.optionFrom}} | {{t:cliReference.optionLabels.yes}} | - |
| `--dry-run` | {{t:cli.commands.config.importMachine.optionDryRun}} | {{t:cliReference.optionLabels.no}} | - |
| `--strategy-from-source` | {{t:cli.commands.config.importMachine.optionStrategyFromSource}} | {{t:cliReference.optionLabels.no}} | - |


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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--password-file <path>` | {{t:cli.commands.config.masterPassword.optionPasswordFile}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-config-master-password-change"></a>
#### change

{{t:cli.commands.config.masterPassword.change.descriptionShort}}

```bash
rdc config master-password change [name] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--password-file <path>` | {{t:cli.commands.config.masterPassword.optionPasswordFile}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-config-master-password-remove"></a>
#### remove

{{t:cli.commands.config.masterPassword.remove.descriptionShort}}

```bash
rdc config master-password remove [name] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |


---

<a id="cli-local-group-datastore"></a>
## 2. {{t:cliReference.sectionTitles.datastore}}

{{t:cli.commands.datastore.description}}

<a id="cli-local-datastore-resize"></a>
### 2.1 resize

{{t:cli.commands.datastore.resize.description}}

```bash
rdc datastore resize <datastore> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--size <size>` | {{t:cli.commands.datastore.resize.sizeOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-datastore-resize-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- resize a datastore
- make a datastore bigger
- shrink a datastore
- grow the datastore
- change datastore size

**{{t:cliReference.cardLabels.for}}**

- resize a datastore
- make a datastore bigger


<a id="cli-local-datastore-fork"></a>
### 2.2 fork

{{t:cli.commands.datastore.fork.description}}

```bash
rdc datastore fork <datastore> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--tag <tag>` | {{t:cli.commands.datastore.fork.tagOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--attach-to <machine>` | {{t:cli.commands.datastore.fork.attachToOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--writes <disposition>` | {{t:cli.commands.datastore.fork.writesOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--cow-size <size>` | {{t:cli.commands.datastore.fork.cowSizeOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-datastore-fork-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- fork a datastore
- copy a datastore quickly
- clone a datastore
- make a test copy of a datastore
- snapshot copy of a datastore

**{{t:cliReference.cardLabels.for}}**

- fork a datastore
- copy a datastore quickly


<a id="cli-local-datastore-status"></a>
### 2.3 status

{{t:cli.commands.datastore.status.description}}

```bash
rdc datastore status <datastore> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-datastore-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- datastore status
- show one datastore
- how is the datastore
- is the datastore attached
- details of a datastore

**{{t:cliReference.cardLabels.for}}**

- datastore status
- show one datastore


<a id="cli-local-datastore-create"></a>
### 2.4 create

{{t:cli.commands.datastore.create.description}}

```bash
rdc datastore create <datastore> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.datastore.create.machineOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--size <size>` | {{t:cli.commands.datastore.create.sizeOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--backend <type>` | {{t:cli.commands.datastore.create.backendOption}} | {{t:cliReference.optionLabels.no}} | `local` |
| `--pool <name>` | {{t:cli.commands.datastore.create.poolOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--image <name>` | {{t:cli.commands.datastore.create.imageOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--cluster <name>` | {{t:cli.commands.datastore.create.clusterOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-datastore-create-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- create a datastore
- make a new datastore
- add a named datastore to a machine
- a datastore for shared data is needed
- provision a datastore

**{{t:cliReference.cardLabels.for}}**

- create a datastore
- make a new datastore


<a id="cli-local-datastore-list"></a>
### 2.5 list

{{t:cli.commands.datastore.list.description}}

```bash
rdc datastore list [place]
```
<a id="cli-local-datastore-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- what datastores exist
- list datastores
- show the datastores
- which datastores exist
- datastores on a machine

**{{t:cliReference.cardLabels.for}}**

- what datastores exist
- list datastores


<a id="cli-local-datastore-attach"></a>
### 2.6 attach

{{t:cli.commands.datastore.attach.description}}

```bash
rdc datastore attach <datastore> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <machine>` | {{t:cli.commands.datastore.attach.toOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--writes <disposition>` | {{t:cli.commands.datastore.attach.writesOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--cow-size <size>` | {{t:cli.commands.datastore.fork.cowSizeOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-auto` | {{t:cli.commands.datastore.attach.noAutoOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.datastore.attach.forceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--old-machine-is-gone` | {{t:cli.commands.datastore.attach.oldMachineIsGoneOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-datastore-attach-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- attach a datastore
- connect a datastore to a machine
- mount a datastore on a server
- use this datastore on that machine
- plug a datastore into a machine

**{{t:cliReference.cardLabels.for}}**

- attach a datastore
- connect a datastore to a machine


<a id="cli-local-datastore-detach"></a>
### 2.7 detach

{{t:cli.commands.datastore.detach.description}}

```bash
rdc datastore detach <datastore> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--discard` | {{t:cli.commands.datastore.detach.discardOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-datastore-detach-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- detach a datastore
- disconnect a datastore
- unmount a datastore from a machine
- stop using a datastore on this machine
- release a datastore

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--snapshot <label>` | {{t:cli.commands.cluster.snapshot.create.labelOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-datastore-snapshot-create-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- snapshot a datastore
- take a datastore snapshot
- save the datastore state
- checkpoint a datastore
- back up a datastore point in time

**{{t:cliReference.cardLabels.for}}**

- snapshot a datastore
- take a datastore snapshot


<a id="cli-local-datastore-snapshot-list"></a>
#### list

{{t:cli.commands.datastore.snapshot.list.description}}

```bash
rdc datastore snapshot list <datastore> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-datastore-snapshot-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- list datastore snapshots
- what snapshots does the datastore have
- show datastore snapshot history
- which datastore checkpoints exist
- datastore snapshots

**{{t:cliReference.cardLabels.for}}**

- list datastore snapshots
- what snapshots does the datastore have


<a id="cli-local-datastore-delete"></a>
### 2.9 delete

{{t:cli.commands.datastore.delete.description}}

```bash
rdc datastore delete <datastore> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.datastore.delete.forceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--forget-record` | {{t:cli.commands.datastore.delete.forgetOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-datastore-delete-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- delete a datastore
- destroy a datastore and its data
- remove the datastore for good
- wipe a datastore
- this datastore is no longer needed

**{{t:cliReference.cardLabels.for}}**

- delete a datastore
- destroy a datastore and its data


---

<a id="cli-local-group-machine"></a>
## 3. {{t:cliReference.sectionTitles.machine}}

{{t:cli.commands.machine.description}}

<a id="cli-local-machine-list"></a>
### 3.1 list

{{t:cli.commands.machine.list.description}}

```bash
rdc machine list [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--search <text>` | {{t:cli.options.searchInName}} | {{t:cliReference.optionLabels.no}} | - |
| `--sort <field>` | {{t:cli.options.sortByField}} | {{t:cliReference.optionLabels.no}} | - |
| `--desc` | {{t:cli.options.sortDesc}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- list machines
- what machines exist
- show the servers
- which machines are configured
- list hosts

**{{t:cliReference.cardLabels.for}}**

- list machines
- what machines exist


<a id="cli-local-machine-health"></a>
### 3.2 health

{{t:cli.commands.machine.health.description}}

{{t:cliReference.supplements.machine.health.afterDescription}}

```bash
rdc machine health <name>
```
<a id="cli-local-machine-health-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- is the machine healthy
- check machine health
- health check for a pipeline
- run the machine health check
- is this server ok

**{{t:cliReference.cardLabels.for}}**

- is the machine healthy
- check machine health


<a id="cli-local-machine-repair"></a>
### 3.3 repair

{{t:cli.commands.machine.repair.description}}

```bash
rdc machine repair <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.machine.repair.optionDryRun}} | {{t:cliReference.optionLabels.no}} | - |
| `--code <code>` | {{t:cli.commands.machine.repair.optionCode}} | {{t:cliReference.optionLabels.no}} | - |
| `--with-backup` | {{t:cli.commands.machine.repair.optionWithBackup}} | {{t:cliReference.optionLabels.no}} | - |
| `--window-override` | {{t:cli.commands.machine.repair.optionWindowOverride}} | {{t:cliReference.optionLabels.no}} | - |
| `--set-window <window>` | {{t:cli.commands.machine.repair.optionSetWindow}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-repair-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- repair a machine
- fix machine health problems
- auto fix the server
- apply safe repairs
- the health check failed, fix it

**{{t:cliReference.cardLabels.for}}**

- repair a machine
- fix machine health problems


<a id="cli-local-machine-provision"></a>
### 3.4 provision

{{t:cli.commands.machine.provision.description}}

```bash
rdc machine provision <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--provider <name>` | {{t:cli.commands.machine.provision.optionProvider}} | {{t:cliReference.optionLabels.yes}} | - |
| `--region <region>` | {{t:cli.commands.machine.provision.optionRegion}} | {{t:cliReference.optionLabels.no}} | - |
| `--type <type>` | {{t:cli.commands.machine.provision.optionType}} | {{t:cliReference.optionLabels.no}} | - |
| `--image <image>` | {{t:cli.commands.machine.provision.optionImage}} | {{t:cliReference.optionLabels.no}} | - |
| `--ssh-user <user>` | {{t:cli.commands.machine.provision.optionSshUser}} | {{t:cliReference.optionLabels.no}} | - |
| `--base-domain <domain>` | {{t:cli.commands.machine.provision.optionBaseDomain}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-infra` | {{t:cli.commands.machine.provision.optionNoInfra}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-provision-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- provision a machine
- create a cloud server
- spin up a new VM
- get a new machine from the provider
- launch a cloud machine

**{{t:cliReference.cardLabels.for}}**

- provision a machine
- create a cloud server


<a id="cli-local-machine-deprovision"></a>
### 3.5 deprovision

{{t:cli.commands.machine.deprovision.description}}

```bash
rdc machine deprovision <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.commands.machine.deprovision.optionForce}} | {{t:cliReference.optionLabels.no}} | - |
| `--archive-repos` | {{t:cli.commands.machine.deprovision.optionArchiveRepos}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-deprovision-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- destroy a cloud machine
- deprovision a server
- delete the cloud VM
- tear down a provisioned machine
- shut down and delete a cloud host

**{{t:cliReference.cardLabels.for}}**

- destroy a cloud machine
- deprovision a server


<a id="cli-local-machine-prune"></a>
### 3.6 prune

{{t:cli.commands.machine.prune.description}}

```bash
rdc machine prune <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.machine.prune.dryRunOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--orphaned-repos` | {{t:cli.commands.machine.prune.orphanedReposOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--prune-unknown` | {{t:cli.commands.machine.prune.pruneUnknownOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--push-bases` | {{t:cli.commands.machine.prune.pushBases.option}} | {{t:cliReference.optionLabels.no}} | - |
| `--force-delete-mounted` | {{t:cli.commands.machine.prune.forceDeleteMountedOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.options.force}} | {{t:cliReference.optionLabels.no}} | - |
| `--grace-days <days>` | {{t:cli.options.graceDays}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-prune-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- prune a machine
- clean orphaned resources
- remove stale snapshots on a machine
- free space on a server
- garbage collect a machine
- what have pushes left on a server

**{{t:cliReference.cardLabels.for}}**

- prune a machine
- clean orphaned resources


<a id="cli-local-machine-converge"></a>
### 3.7 converge

{{t:cli.commands.machine.converge.description}}

```bash
rdc machine converge <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.machine.converge.dryRunOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--json` | {{t:cli.commands.machine.converge.jsonOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--include-unknown` | {{t:cli.commands.machine.converge.includeUnknownOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--policy <policy>` | {{t:cli.commands.machine.converge.policyOption}} | {{t:cliReference.optionLabels.no}} | `epoch` |
| `--continue-on-error` | {{t:cli.commands.machine.converge.continueOnErrorOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-converge-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- converge a machine
- update stale repository daemons
- move daemons to the new runtime layout
- fix old daemons on a machine
- bring a machine up to the current layout

**{{t:cliReference.cardLabels.for}}**

- converge a machine
- update stale repository daemons


<a id="cli-local-machine-add"></a>
### 3.8 add

{{t:cli.commands.machine.add.description}}

```bash
rdc machine add <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--ip <address>` | {{t:cli.options.machineIp}} | {{t:cliReference.optionLabels.yes}} | - |
| `--user <username>` | {{t:cli.options.sshUser}} | {{t:cliReference.optionLabels.yes}} | - |
| `--port <port>` | {{t:cli.options.sshPort}} | {{t:cliReference.optionLabels.no}} | `22` |
| `--ask-password` | {{t:cli.commands.machine.add.optionAskPassword}} | {{t:cliReference.optionLabels.no}} | - |
| `--password-env <var>` | {{t:cli.commands.machine.add.optionPasswordEnv}} | {{t:cliReference.optionLabels.no}} | - |
| `--password <value>` | {{t:cli.commands.machine.add.optionPassword}} | {{t:cliReference.optionLabels.no}} | - |
| `--host-key <fingerprint>` | {{t:cli.commands.machine.add.optionHostKey}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-add-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- add a machine
- register a server
- add a server to the config
- connect a new machine
- include a host in the config

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-infra-push-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- push the infra config
- apply infrastructure settings to a machine
- deploy the infra config
- send infra settings to the server
- sync infrastructure to a machine

**{{t:cliReference.cardLabels.for}}**

- push the infra config
- apply infrastructure settings to a machine


<a id="cli-local-machine-infra-set"></a>
#### set

{{t:cli.commands.machine.infra.set.description}}

```bash
rdc machine infra set <machine> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--public-ipv4 <ip>` | {{t:cli.commands.machine.infra.set.optionPublicIPv4}} | {{t:cliReference.optionLabels.no}} | - |
| `--public-ipv6 <ip>` | {{t:cli.commands.machine.infra.set.optionPublicIPv6}} | {{t:cliReference.optionLabels.no}} | - |
| `--private-address <ip>` | {{t:cli.commands.machine.infra.set.optionPrivateAddress}} | {{t:cliReference.optionLabels.no}} | - |
| `--base-domain <domain>` | {{t:cli.commands.machine.infra.set.optionBaseDomain}} | {{t:cliReference.optionLabels.no}} | - |
| `--cert-email <email>` | {{t:cli.commands.machine.infra.set.optionCertEmail}} | {{t:cliReference.optionLabels.no}} | - |
| `--cf-dns-token <token>` | {{t:cli.commands.machine.infra.set.optionCfDnsToken}} | {{t:cliReference.optionLabels.no}} | - |
| `--tcp-ports <ports>` | {{t:cli.commands.machine.infra.set.optionTcpPorts}} | {{t:cliReference.optionLabels.no}} | - |
| `--udp-ports <ports>` | {{t:cli.commands.machine.infra.set.optionUdpPorts}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-infra-set-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- set the infra config
- change infrastructure settings
- configure machine infrastructure
- set the public domain for a machine
- edit machine infra

**{{t:cliReference.cardLabels.for}}**

- set the infra config
- change infrastructure settings


<a id="cli-local-machine-infra-show"></a>
#### show

{{t:cli.commands.machine.infra.show.description}}

```bash
rdc machine infra show <machine>
```
<a id="cli-local-machine-infra-show-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show infra config
- what infrastructure is configured
- display machine infra settings
- how is the machine infrastructure set
- read the infra config

**{{t:cliReference.cardLabels.for}}**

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

**{{t:cliReference.cardLabels.questions}}**

- clear the certificate cache
- delete cached certificates
- remove cached TLS certs
- reset the certificate cache
- wipe TLS cache

**{{t:cliReference.cardLabels.for}}**

- clear the certificate cache
- delete cached certificates


<a id="cli-local-machine-infra-tls-pull"></a>
**pull:**

{{t:cli.commands.machine.infra.tls.pull.description}}

```bash
rdc machine infra tls pull <machine> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--no-prune` | {{t:cli.commands.machine.infra.tls.pull.optionNoPrune}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-machine-infra-tls-push"></a>
**push:**

{{t:cli.commands.machine.infra.tls.push.description}}

```bash
rdc machine infra tls push <machine> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-infra-tls-push-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- push the certificates
- upload TLS certificates to a machine
- deploy cached certificates
- send the certs to the server
- install cached TLS certs

**{{t:cliReference.cardLabels.for}}**

- push the certificates
- upload TLS certificates to a machine


<a id="cli-local-machine-infra-tls-status"></a>
**status:**

{{t:cli.commands.machine.infra.tls.status.description}}

```bash
rdc machine infra tls status
```
<a id="cli-local-machine-infra-tls-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show cached certificates
- what certificates are cached
- TLS certificate status
- list cached TLS certs
- are the certificates cached

**{{t:cliReference.cardLabels.for}}**

- show cached certificates
- what certificates are cached


<a id="cli-local-machine-remove"></a>
### 3.10 remove

{{t:cli.commands.machine.remove.description}}

```bash
rdc machine remove <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.machine.remove.forceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--archive-repos` | {{t:cli.commands.machine.deprovision.optionArchiveRepos}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-remove-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- remove a machine
- delete a server from the config
- forget a machine
- unregister a host
- drop a machine

**{{t:cliReference.cardLabels.for}}**

- remove a machine
- delete a server from the config

**{{t:cliReference.cardLabels.notFor}}**

- destroying a rented machine {{t:cliReference.cardLabels.useInstead}}: [`rdc machine deprovision`](#cli-local-machine-deprovision)


<a id="cli-local-machine-restart-services"></a>
### 3.11 restart-services

{{t:cli.commands.machine.restartServices.description}}

```bash
rdc machine restart-services <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--include-docker` | {{t:cli.commands.machine.restartServices.includeDockerOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.machine.restartServices.repoOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--json` | {{t:cli.commands.machine.restartServices.jsonOption}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-restart-services-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- restart machine services
- restart the Rediacc services
- reload services after an update
- restart daemons on a machine
- pick up the new agent version

**{{t:cliReference.cardLabels.for}}**

- restart machine services
- restart the Rediacc services

**{{t:cliReference.cardLabels.notFor}}**

- one app is to be restarted: its repository is stopped and then started again, the services of the machine stay as they are {{t:cliReference.cardLabels.useInstead}}: [`rdc repo up`](#cli-local-repo-up)


<a id="cli-local-machine-scan-keys"></a>
### 3.12 scan-keys

{{t:cli.commands.machine.scanKeys.description}}

```bash
rdc machine scan-keys [name] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-scan-keys-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- scan ssh host keys
- refresh host keys
- trust the machine host key
- ssh host key changed, rescan
- collect host keys

**{{t:cliReference.cardLabels.for}}**

- scan ssh host keys
- refresh host keys


<a id="cli-local-machine-setup"></a>
### 3.13 setup

{{t:cli.commands.machine.setup.description}}

```bash
rdc machine setup <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--datastore-path <path>` | {{t:cli.commands.machine.setup.datastoreOption}} | {{t:cliReference.optionLabels.no}} | `/mnt/rediacc` |
| `--datastore-size <size>` | {{t:cli.commands.machine.setup.datastoreSizeOption}} | {{t:cliReference.optionLabels.no}} | `95%` |
| `--no-converge` | {{t:cli.commands.machine.setup.noConvergeOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--offline` | {{t:cli.commands.machine.setup.offlineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-setup-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- set up a machine
- prepare a server for repositories
- install the Rediacc agent on a machine
- initialize a new host
- bootstrap a machine

**{{t:cliReference.cardLabels.for}}**

- set up a machine
- prepare a server for repositories


<a id="cli-local-machine-status"></a>
### 3.14 status

{{t:cli.commands.machine.status.description}}

```bash
rdc machine status [name] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--system` | {{t:cli.options.querySystem}} | {{t:cliReference.optionLabels.no}} | - |
| `--repositories` | {{t:cli.options.queryRepositories}} | {{t:cliReference.optionLabels.no}} | - |
| `--containers` | {{t:cli.options.queryContainers}} | {{t:cliReference.optionLabels.no}} | - |
| `--services` | {{t:cli.options.queryServices}} | {{t:cliReference.optionLabels.no}} | - |
| `--network` | {{t:cli.options.queryNetwork}} | {{t:cliReference.optionLabels.no}} | - |
| `--block-devices` | {{t:cli.options.queryBlockDevices}} | {{t:cliReference.optionLabels.no}} | - |
| `--licenses` | {{t:cli.options.queryLicenses}} | {{t:cliReference.optionLabels.no}} | - |
| `--storage-health` | {{t:cli.options.queryStorageHealth}} | {{t:cliReference.optionLabels.no}} | - |
| `--datastores` | {{t:cli.options.queryDatastores}} | {{t:cliReference.optionLabels.no}} | - |
| `--health-check` | {{t:cli.commands.machine.status.healthCheck}} | {{t:cliReference.optionLabels.no}} | - |
| `--stability-check` | {{t:cli.commands.machine.status.stabilityCheck}} | {{t:cliReference.optionLabels.no}} | - |
| `--search <text>` | {{t:cli.options.searchRepos}} | {{t:cliReference.optionLabels.no}} | - |
| `--sync-certs` | {{t:cli.options.querySyncCerts}} | {{t:cliReference.optionLabels.no}} | - |
| `--strict` | {{t:cli.options.queryStrict}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- machine status
- how is the machine
- show server state
- is the machine up
- resources on a machine

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-gpu-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- list gpus
- which gpus does the machine have
- show CDI devices
- gpu grants on a machine
- what graphics devices are available

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <key>` | {{t:cli.commands.machine.access.optionKey}} | {{t:cliReference.optionLabels.yes}} | - |
| `--ipv4 <cidrs>` | {{t:cli.commands.config.access.optionIpv4}} | {{t:cliReference.optionLabels.no}} | - |
| `--ipv6 <cidrs>` | {{t:cli.commands.config.access.optionIpv6}} | {{t:cliReference.optionLabels.no}} | - |
| `--clear-ranges` | {{t:cli.commands.machine.access.set.optionClearRanges}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-machine-access-set-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- bind an access key to a machine
- give a key access to a machine
- attach a key to a server
- allow this key on a machine
- set machine access

**{{t:cliReference.cardLabels.for}}**

- bind an access key to a machine
- give a key access to a machine


<a id="cli-local-machine-access-remove"></a>
#### remove

{{t:cli.commands.machine.access.remove.description}}

```bash
rdc machine access remove <machine> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <key>` | {{t:cli.commands.machine.access.optionKey}} | {{t:cliReference.optionLabels.yes}} | - |

<a id="cli-local-machine-access-remove-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- remove an access key from a machine
- unbind a key
- revoke a key on a machine
- take a key off a server
- stop this key reaching the machine

**{{t:cliReference.cardLabels.for}}**

- remove an access key from a machine
- unbind a key


<a id="cli-local-machine-access-show"></a>
#### show

{{t:cli.commands.machine.access.show.description}}

```bash
rdc machine access show <machine>
```
<a id="cli-local-machine-access-show-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- which keys access this machine
- show machine access
- who can reach this server
- list keys bound to a machine
- what ranges does a key resolve to

**{{t:cliReference.cardLabels.for}}**

- which keys access this machine
- show machine access


<a id="cli-local-machine-access-push"></a>
#### push

{{t:cli.commands.machine.access.push.description}}

```bash
rdc machine access push <machine> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.machine.access.push.optionDryRun}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-machine-enrol"></a>
### 3.17 enrol

{{t:cli.commands.machine.enrol.description}}

```bash
rdc machine enrol <machine> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--password-env <var>` | {{t:cli.commands.machine.enrol.optionPasswordEnv}} | {{t:cliReference.optionLabels.no}} | - |
| `--user <user>` | {{t:cli.commands.machine.enrol.optionUser}} | {{t:cliReference.optionLabels.no}} | `root` |
| `--role <role>` | {{t:cli.commands.machine.enrol.optionRole}} | {{t:cliReference.optionLabels.no}} | `admin` |
| `--notice-file <path>` | {{t:cli.commands.machine.enrol.optionNoticeFile}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-machine-fingerprint"></a>
### 3.18 fingerprint

{{t:cli.commands.machine.fingerprint.description}}

```bash
rdc machine fingerprint [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--ip <address>` | {{t:cli.commands.machine.fingerprint.optionIp}} | {{t:cliReference.optionLabels.yes}} | - |
| `--port <port>` | {{t:cli.options.sshPort}} | {{t:cliReference.optionLabels.no}} | `22` |

<a id="cli-local-machine-fingerprint-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show the fingerprint of a new server
- check a server before adding it
- what is the ssh fingerprint of this ip
- compare the host key with the one of the provider
- is this really the new server

**{{t:cliReference.cardLabels.for}}**

- show the fingerprint of a new server
- check a server before adding it


---

<a id="cli-local-group-cluster"></a>
## 4. {{t:cliReference.sectionTitles.cluster}}

{{t:cli.commands.cluster.description}}

<a id="cli-local-cluster-create"></a>
### 4.1 create

{{t:cli.commands.cluster.create.description}}

```bash
rdc cluster create <cluster> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--provider <provider>` | {{t:cli.commands.cluster.create.providerOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--pool <spec...>` | {{t:cli.commands.cluster.create.poolOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--declare-only` | {{t:cli.commands.cluster.create.declareOnlyOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--network-cidr <cidr>` | {{t:cli.commands.cluster.create.cidrOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--network-primitive <primitive>` | {{t:cli.commands.cluster.create.primitiveOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--control-node <machine>` | {{t:cli.commands.cluster.create.controlNodeOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--net-name <name>` | {{t:cli.commands.cluster.create.netNameOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--net-base <prefix>` | {{t:cli.commands.cluster.create.netBaseOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--net-offset <n>` | {{t:cli.commands.cluster.create.netOffsetOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--control-id <n>` | {{t:cli.commands.cluster.create.controlIdOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--docker-registry <endpoint>` | {{t:cli.commands.cluster.create.dockerRegistryOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--ssh-user <user>` | {{t:cli.commands.cluster.create.sshUserOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--base-domain <domain>` | {{t:cli.commands.cluster.create.baseDomainOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--control-ds-size <size>` | {{t:cli.commands.cluster.create.controlDsSizeOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--control-ds-backend <backend>` | {{t:cli.commands.cluster.create.controlDsBackendOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--control-ds-pool <pool>` | {{t:cli.commands.cluster.create.controlDsPoolOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--embedded-registry` | {{t:cli.commands.cluster.create.embeddedRegistryOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-cluster-create-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- create a cluster
- provision the cluster
- bring up a new cluster
- build a cluster from config
- set up a cluster

**{{t:cliReference.cardLabels.for}}**

- create a cluster
- provision the cluster


<a id="cli-local-cluster-status"></a>
### 4.2 status

{{t:cli.commands.cluster.status.description}}

```bash
rdc cluster status [cluster]
```
<a id="cli-local-cluster-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show the clusters
- cluster status
- what clusters exist
- how are the cluster pools
- list clusters and pools

**{{t:cliReference.cardLabels.for}}**

- show the clusters
- cluster status


<a id="cli-local-cluster-scale"></a>
### 4.3 scale

{{t:cli.commands.cluster.scale.description}}

```bash
rdc cluster scale <cluster> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--pool <pool>` | {{t:cli.commands.cluster.scale.poolOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--count <n>` | {{t:cli.commands.cluster.scale.countOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-cluster-scale-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- scale the cluster
- add more nodes to a pool
- shrink a cluster pool
- change the pool size
- resize the cluster

**{{t:cliReference.cardLabels.for}}**

- scale the cluster
- add more nodes to a pool


<a id="cli-local-cluster-destroy"></a>
### 4.4 destroy

{{t:cli.commands.cluster.destroy.description}}

```bash
rdc cluster destroy <cluster> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.commands.cluster.destroy.forceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-cluster-destroy-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- delete a cluster
- destroy the cluster
- tear down the whole cluster
- remove a cluster and its nodes
- this cluster is no longer needed

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--tag <tag>` | {{t:cli.commands.cluster.fork.tagOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--to <dest-cluster>` | {{t:cli.commands.cluster.fork.toOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--writes <disposition>` | {{t:cli.commands.cluster.fork.writesOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--up` | {{t:cli.commands.cluster.fork.upOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-cluster-fork-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- clone a cluster
- fork the cluster
- copy a cluster with its data
- make a test copy of the cluster
- duplicate the whole cluster

**{{t:cliReference.cardLabels.for}}**

- clone a cluster
- fork the cluster


<a id="cli-local-cluster-migrate"></a>
### 4.7 migrate

{{t:cli.commands.cluster.migrate.description}}

```bash
rdc cluster migrate <cluster> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <machine>` | {{t:cli.commands.cluster.migrate.toOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-cluster-migrate-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- move the cluster
- migrate the cluster elsewhere
- relocate a cluster
- shift the cluster to new machines
- transfer a cluster

**{{t:cliReference.cardLabels.for}}**

- move the cluster
- migrate the cluster elsewhere


<a id="cli-local-cluster-join"></a>
### 4.8 join

{{t:cli.commands.cluster.join.description}}

```bash
rdc cluster join <machine> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--cluster <name>` | {{t:cli.commands.cluster.join.clusterOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-cluster-join-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- add a machine to the cluster
- join a node to a cluster
- make this machine a cluster agent
- grow the cluster with a new node
- enroll a server in the cluster

**{{t:cliReference.cardLabels.for}}**

- add a machine to the cluster
- join a node to a cluster


<a id="cli-local-cluster-evict"></a>
### 4.9 evict

{{t:cli.commands.cluster.evict.description}}

```bash
rdc cluster evict <machine> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.commands.cluster.evict.forceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-cluster-evict-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- remove a node from the cluster
- evict a node
- take this machine out of the cluster
- kick a node out
- drop a cluster member

**{{t:cliReference.cardLabels.for}}**

- remove a node from the cluster
- evict a node


<a id="cli-local-cluster-rehearse"></a>
### 4.10 rehearse

{{t:cli.commands.cluster.rehearse.description}}

```bash
rdc cluster rehearse <cluster> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--on <dest-cluster>` | {{t:cli.commands.cluster.rehearse.onOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--tag <tag>` | {{t:cli.commands.cluster.rehearse.tagOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-cluster-rehearse-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- rehearse a cluster change
- test a cluster in a throwaway copy
- boot a disposable cluster fork
- dry run the cluster before touching it
- try the cluster and discard it

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--snapshot <label>` | {{t:cli.commands.cluster.snapshot.create.labelOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-cluster-snapshot-create-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- snapshot the cluster
- take a cluster snapshot
- save the cluster state
- checkpoint the entire cluster
- back up cluster state

**{{t:cliReference.cardLabels.for}}**

- snapshot the cluster
- take a cluster snapshot


<a id="cli-local-cluster-snapshot-list"></a>
#### list

{{t:cli.commands.cluster.snapshot.list.description}}

```bash
rdc cluster snapshot list <cluster> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-cluster-snapshot-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- list cluster snapshots
- what snapshots does the cluster have
- show cluster snapshots
- which cluster checkpoints exist
- cluster snapshot history

**{{t:cliReference.cardLabels.for}}**

- list cluster snapshots
- what snapshots does the cluster have


---

<a id="cli-local-group-mcp"></a>
## 5. {{t:cliReference.sectionTitles.mcp}}

{{t:cli.commands.mcp.description}}

<a id="cli-local-mcp-serve"></a>
### 5.1 serve

{{t:cli.commands.mcp.serve.description}}

```bash
rdc mcp serve [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--config <name>` | {{t:cli.commands.mcp.serve.configOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--timeout <ms>` | {{t:cli.commands.mcp.serve.timeoutOption}} | {{t:cliReference.optionLabels.no}} | `120000` |


---

<a id="cli-local-group-repo"></a>
## 6. {{t:cliReference.sectionTitles.repo}}

{{t:cli.commands.repo.description}}

<a id="cli-local-repo-up"></a>
### 6.1 up

{{t:cli.commands.repo.up.description}}

```bash
rdc repo up [ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--no-start` | {{t:cli.commands.repo.up.noStartOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-checkpoint` | {{t:cli.commands.repo.up.skipCheckpointOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--tls` | {{t:cli.commands.repo.up.tlsOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--take-network-back <copy>` | {{t:cli.commands.repo.up.optionTakeNetworkBack}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-wait` | {{t:cli.commands.repo.up.noWaitOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--all` | {{t:cli.commands.repo.up.allOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.repo.batchMachineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--include-forks` | {{t:cli.commands.repo.upAll.includeForksOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--parallel` | {{t:cli.commands.repo.upAll.parallelOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--concurrency <n>` | {{t:cli.commands.repo.upAll.concurrencyOption}} | {{t:cliReference.optionLabels.no}} | `3` |
| `-y, --yes` | {{t:cli.commands.repo.yesOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-up-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- start a repository
- deploy the app
- bring a repo up
- update and restart the repo
- run the application
- mount a repository without starting it

**{{t:cliReference.cardLabels.for}}**

- start a repository
- deploy the app


<a id="cli-local-repo-down"></a>
### 6.2 down

{{t:cli.commands.repo.down.description}}

```bash
rdc repo down [ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--unmount` | {{t:cli.commands.repo.down.unmountOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--checkpoint` | {{t:cli.commands.repo.down.checkpointOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--all` | {{t:cli.commands.repo.down.allOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.repo.batchMachineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.commands.repo.yesOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-down-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- stop a repository
- bring a repo down
- shut down the app
- stop the containers
- turn the repo off
- unmount and lock a repository

**{{t:cliReference.cardLabels.for}}**

- stop a repository
- bring a repo down


<a id="cli-local-repo-status"></a>
### 6.3 status

{{t:cli.commands.repo.status.description}}

```bash
rdc repo status <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- repo status
- is the repo running
- show repository state
- how many containers are up
- how much disk does the repo use

**{{t:cliReference.cardLabels.for}}**

- repo status
- is the repo running


<a id="cli-local-repo-health"></a>
### 6.4 health

{{t:cli.commands.repo.health.description}}

```bash
rdc repo health <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-health-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- is the repo healthy
- run repo health checks
- health of a repository
- check the app health
- did the repo pass its checks

**{{t:cliReference.cardLabels.for}}**

- is the repo healthy
- run repo health checks


<a id="cli-local-repo-repair"></a>
### 6.5 repair

{{t:cli.commands.repo.repair.description}}

```bash
rdc repo repair <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.repo.repair.optionDryRun}} | {{t:cliReference.optionLabels.no}} | - |
| `--with-backup` | {{t:cli.commands.repo.repair.optionWithBackup}} | {{t:cliReference.optionLabels.no}} | - |
| `--window-override` | {{t:cli.commands.repo.repair.optionWindowOverride}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.commands.repo.repair.optionYes}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-repair-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- repair a repo
- fix repository problems
- run the repair function
- auto fix the app
- health failed, repair the repo

**{{t:cliReference.cardLabels.for}}**

- repair a repo
- fix repository problems


<a id="cli-local-repo-cat"></a>
### 6.6 cat

{{t:cli.commands.repo.cat.description}}

```bash
rdc repo cat <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--remote-file <path>` | {{t:cli.commands.repo.cat.remoteFileOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--max-bytes <n>` | {{t:cli.commands.repo.cat.maxBytesOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--offset <n>` | {{t:cli.commands.repo.cat.offsetOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--head <lines>` | {{t:cli.commands.repo.cat.headOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--tail <lines>` | {{t:cli.commands.repo.cat.tailOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--stat` | {{t:cli.commands.repo.cat.statOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--force-binary` | {{t:cli.commands.repo.cat.forceBinaryOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-cat-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- read a file in a repo
- show a file from a repository
- cat a file in the repo
- print part of a file
- look at a file inside the repo

**{{t:cliReference.cardLabels.for}}**

- read a file in a repo
- show a file from a repository


<a id="cli-local-repo-diff"></a>
### 6.7 diff

{{t:cli.commands.repo.diff.description}}

```bash
rdc repo diff <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--base <ref>` | {{t:cli.commands.repo.diff.baseOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--name-only` | {{t:cli.commands.repo.diff.nameOnlyOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--stat` | {{t:cli.commands.repo.diff.statOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--content [path]` | {{t:cli.commands.repo.diff.contentOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--fast` | {{t:cli.commands.repo.diff.fastOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-diff-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- diff two repos
- what changed between forks
- compare a fork with its parent
- file differences between repositories
- show added and modified files

**{{t:cliReference.cardLabels.for}}**

- diff two repos
- what changed between forks


<a id="cli-local-repo-list"></a>
### 6.8 list

{{t:cli.commands.repo.list.description}}

```bash
rdc repo list [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--datastore <name>` | {{t:cli.commands.repo.list.datastoreOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- list repositories
- what repos exist
- show the repos
- which repositories are on this machine
- list apps

**{{t:cliReference.cardLabels.for}}**

- list repositories
- what repos exist


<a id="cli-local-repo-create"></a>
### 6.9 create

{{t:cli.commands.repo.create.description}}

```bash
rdc repo create <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--datastore <name>` | {{t:cli.commands.repo.create.datastoreOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--size <size>` | {{t:cli.commands.repo.create.sizeOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-docker` | {{t:cli.commands.repo.create.noDockerOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-create-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- create a repository
- make a new repo
- set up a new app repository
- add a repo on a machine
- new repository

**{{t:cliReference.cardLabels.for}}**

- create a repository
- make a new repo


<a id="cli-local-repo-delete"></a>
### 6.10 delete

{{t:cli.commands.repo.delete.description}}

```bash
rdc repo delete <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--archive-config` | {{t:cli.commands.repo.delete.archiveOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--purge-backups` | {{t:cli.commands.repo.delete.purgeBackupsOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--now` | {{t:cli.commands.repo.delete.nowOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--old-disk` | {{t:cli.commands.repo.delete.oldDisk.option}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-delete-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- delete a repository
- remove a repo and its data
- destroy a repo
- get rid of this repository
- wipe a repo

**{{t:cliReference.cardLabels.for}}**

- delete a repository
- remove a repo and its data


<a id="cli-local-repo-commit"></a>
### 6.11 commit

{{t:cli.commands.repo.commit.description}}

```bash
rdc repo commit <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--message <msg>` | {{t:cli.commands.repo.commit.messageOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--author <author>` | {{t:cli.commands.repo.commit.authorOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-commit-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- commit a fork
- freeze the changes as a commit
- save the working fork as a commit
- make an immutable commit
- record the fork state

**{{t:cliReference.cardLabels.for}}**

- commit a fork
- freeze the changes as a commit


<a id="cli-local-repo-branch"></a>
### 6.12 branch

{{t:cli.commands.repo.branch.description}}

```bash
rdc repo branch <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--branch <branch>` | {{t:cli.commands.repo.branch.branchOption}} | {{t:cliReference.optionLabels.yes}} | - |


<a id="cli-local-repo-checkout"></a>
### 6.13 checkout

{{t:cli.commands.repo.checkout.description}}

```bash
rdc repo checkout <commit-or-branch-ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--tag <name>` | {{t:cli.commands.repo.checkout.tagOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--from <workingFork>` | {{t:cli.commands.repo.checkout.fromOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-checkout-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- check out a commit
- get a working copy of a commit
- make a writable fork from a commit
- switch a fork to a commit
- open a commit for editing

**{{t:cliReference.cardLabels.for}}**

- check out a commit
- get a working copy of a commit


<a id="cli-local-repo-log"></a>
### 6.14 log

{{t:cli.commands.repo.log.description}}

```bash
rdc repo log <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-log-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show commit history
- repo log
- what commits led here
- history of a fork
- walk the commits

**{{t:cliReference.cardLabels.for}}**

- show commit history
- repo log


<a id="cli-local-repo-merge"></a>
### 6.15 merge

{{t:cli.commands.repo.merge.description}}

```bash
rdc repo merge <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--from <source>` | {{t:cli.commands.repo.merge.fromOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--force` | {{t:cli.commands.repo.merge.forceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--resolve <ours|theirs>` | {{t:cli.commands.repo.merge.resolveOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--base <guid>` | {{t:cli.commands.repo.merge.baseOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-merge-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- merge a fork
- merge a commit into a working fork
- combine two forks
- bring changes into the fork
- merge changes from a commit

**{{t:cliReference.cardLabels.for}}**

- merge a fork
- merge a commit into a working fork


<a id="cli-local-repo-gc"></a>
### 6.16 gc

{{t:cli.commands.repo.gc.description}}

```bash
rdc repo gc [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--apply` | {{t:cli.commands.repo.gc.applyOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-gc-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- garbage collect commits
- clean up unreachable commits
- free space from old commits
- gc the repositories
- remove unreferenced commits

**{{t:cliReference.cardLabels.for}}**

- garbage collect commits
- clean up unreachable commits


<a id="cli-local-repo-fork"></a>
### 6.17 fork

{{t:cli.commands.repo.fork.description}}

```bash
rdc repo fork <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--tag <name>` | {{t:cli.commands.repo.fork.tagOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--checkpoint` | {{t:cli.commands.repo.down.checkpointOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--immutable` | {{t:cli.commands.repo.fork.immutableOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--read-only` | {{t:cli.commands.repo.fork.readOnlyOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--writable <path>` | {{t:cli.commands.repo.fork.writableOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--to <machine>` | {{t:cli.commands.repo.fork.toOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--up` | {{t:cli.commands.repo.fork.upOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-wait` | {{t:cli.commands.repo.fork.detachOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-fork-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- fork a repository
- make a copy of the repo to test
- clone a repo quickly
- copy a repo with its data
- create a test fork

**{{t:cliReference.cardLabels.for}}**

- fork a repository
- make a copy of the repo to test


<a id="cli-local-repo-replicate"></a>
### 6.18 replicate

{{t:cli.commands.repo.replicate.description}}

```bash
rdc repo replicate <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--replicas <n>` | {{t:cli.commands.repo.replicate.replicasOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--image <image>` | {{t:cli.commands.repo.replicate.imageOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--port <port>` | {{t:cli.commands.repo.replicate.portOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--pvc <name>` | {{t:cli.commands.repo.replicate.pvcOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--primary-app <label>` | {{t:cli.commands.repo.replicate.primaryAppOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--headless` | {{t:cli.commands.repo.replicate.headlessOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--refresh <interval>` | {{t:cli.commands.repo.replicate.refreshOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-repo-replicate-status"></a>
#### status

{{t:cli.commands.repo.replicate.status.description}}

```bash
rdc repo replicate status <ref>
```
<a id="cli-local-repo-replicate-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- replica status
- show replicas
- which replica sets exist
- are replicas current
- list replication

**{{t:cliReference.cardLabels.for}}**

- replica status
- show replicas


<a id="cli-local-repo-replicate-remove"></a>
#### remove

{{t:cli.commands.repo.replicate.remove.description}}

```bash
rdc repo replicate remove <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-replicate-remove-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- remove replicas
- delete a replica set
- stop replicating a repo
- tear down replication
- drop the replicas

**{{t:cliReference.cardLabels.for}}**

- remove replicas
- delete a replica set


<a id="cli-local-repo-replicate-refresh"></a>
#### refresh

{{t:cli.commands.repo.replicate.refresh.description}}

```bash
rdc repo replicate refresh <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-replicate-refresh-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- refresh replicas
- update the replica set
- roll replicas to a new snapshot
- resync replicas
- replace replicas with the latest

**{{t:cliReference.cardLabels.for}}**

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

**{{t:cliReference.cardLabels.questions}}**

- canary status
- show the canaries
- what canaries are running
- list canary sets
- how much traffic goes to the canary

**{{t:cliReference.cardLabels.for}}**

- canary status
- show the canaries


<a id="cli-local-repo-canary-weight"></a>
#### weight

{{t:cli.commands.repo.canary.weight.description}}

```bash
rdc repo canary weight <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--weight <percent>` | {{t:cli.commands.repo.canary.weightOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-canary-weight-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- change canary weight
- increase canary traffic
- send more traffic to the canary
- lower the canary percentage
- set the canary share

**{{t:cliReference.cardLabels.for}}**

- change canary weight
- increase canary traffic


<a id="cli-local-repo-canary-remove"></a>
#### remove

{{t:cli.commands.repo.canary.remove.description}}

```bash
rdc repo canary remove <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-canary-remove-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- remove a canary
- stop the canary
- end a canary release
- delete the canary
- tear down the canary

**{{t:cliReference.cardLabels.for}}**

- remove a canary
- stop the canary


<a id="cli-local-repo-canary-create"></a>
#### create

{{t:cli.commands.repo.canary.create.description}}

```bash
rdc repo canary create <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--image <image>` | {{t:cli.commands.repo.canary.imageOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--port <port>` | {{t:cli.commands.repo.canary.portOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--weight <percent>` | {{t:cli.commands.repo.canary.weightOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--service <name>` | {{t:cli.commands.repo.canary.serviceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--replicas <n>` | {{t:cli.commands.repo.canary.replicasOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-canary-create-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- start a canary
- try a new image on some traffic
- canary release
- roll out gradually
- test a new version on a percent of users

**{{t:cliReference.cardLabels.for}}**

- start a canary
- try a new image on some traffic


<a id="cli-local-repo-resize"></a>
### 6.20 resize

{{t:cli.commands.repo.resize.description}}

```bash
rdc repo resize <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--size <size>` | {{t:cli.commands.repo.resize.sizeOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-resize-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- resize a repo
- shrink a repository
- change repo size offline
- make a repo smaller
- resize the disk image

**{{t:cliReference.cardLabels.for}}**

- resize a repo
- shrink a repository


<a id="cli-local-repo-expand"></a>
### 6.21 expand

{{t:cli.commands.repo.expand.description}}

```bash
rdc repo expand <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--size <size>` | {{t:cli.commands.repo.resize.sizeOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-expand-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- grow a repo without downtime
- expand a mounted repository
- make the repo bigger online
- add space to a running repo
- online grow of a repository

**{{t:cliReference.cardLabels.for}}**

- grow a repo without downtime
- expand a mounted repository


<a id="cli-local-repo-trim"></a>
### 6.22 trim

{{t:cli.commands.repo.trim.description}}

```bash
rdc repo trim [ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--docker` | {{t:cli.commands.repo.trim.dockerOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--docker-volumes` | {{t:cli.commands.repo.trim.dockerVolumesOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--report-only` | {{t:cli.commands.repo.trim.reportOnlyOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-trim-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- trim repositories
- return free space to the pool
- reclaim unused space
- shrink repo images
- release free blocks

**{{t:cliReference.cardLabels.for}}**

- trim repositories
- return free space to the pool


<a id="cli-local-repo-prune"></a>
### 6.23 prune

{{t:cli.commands.repo.prune.description}}

```bash
rdc repo prune [ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--apply` | {{t:cli.commands.repo.prune.applyOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--offline` | {{t:cli.commands.repo.prune.offlineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--all-images` | {{t:cli.commands.repo.prune.allImagesOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-trim` | {{t:cli.commands.repo.prune.noTrimOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-prune-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- prune a repo
- reclaim docker space
- free docker storage
- clean unused images in a repo
- how much docker space can be freed

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--auto-grow <bool>` | {{t:cli.commands.repo.policy.set.autoGrowOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--max-quota <size>` | {{t:cli.commands.repo.policy.set.maxQuotaOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--grow-threshold <percent>` | {{t:cli.commands.repo.policy.set.growThresholdOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--grow-step <step>` | {{t:cli.commands.repo.policy.set.growStepOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--grow-when-free-bytes <size>` | {{t:cli.commands.repo.policy.set.growWhenFreeBytesOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--auto-trim <bool>` | {{t:cli.commands.repo.policy.set.autoTrimOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--trim-interval <hours>` | {{t:cli.commands.repo.policy.set.trimIntervalOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--memory-max <size>` | {{t:cli.commands.repo.policy.set.memoryMaxOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--memory-high <size>` | {{t:cli.commands.repo.policy.set.memoryHighOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--cpu-max <cores>` | {{t:cli.commands.repo.policy.set.cpuMaxOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--io-max <limits>` | {{t:cli.commands.repo.policy.set.ioMaxOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--pids-max <count>` | {{t:cli.commands.repo.policy.set.pidsMaxOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--ram-volume <size>` | {{t:cli.commands.repo.policy.set.ramVolumeOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--clear-limits` | {{t:cli.commands.repo.policy.set.clearLimitsOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--egress <policy>` | {{t:cli.commands.repo.policy.set.egressOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--egress-shells <mode>` | {{t:cli.commands.repo.policy.set.egressShellsOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--lineage <kind>` | {{t:cli.commands.repo.policy.set.lineageOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--workers <state>` | {{t:cli.commands.repo.policy.set.workersOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.repo.policy.set.forceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-policy-set-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- set the size policy
- change the repo size limit
- update policy defaults
- override policy for one repo
- configure repo sizing

**{{t:cliReference.cardLabels.for}}**

- set the size policy
- change the repo size limit


<a id="cli-local-repo-policy-get"></a>
#### get

{{t:cli.commands.repo.policy.get.description}}

```bash
rdc repo policy get [ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-policy-get-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show the size policy
- what is the repo size policy
- get the effective policy
- how large may a repo grow
- display policy

**{{t:cliReference.cardLabels.for}}**

- show the size policy
- what is the repo size policy


<a id="cli-local-repo-push"></a>
### 6.25 push

{{t:cli.commands.repo.push.description}}

```bash
rdc repo push <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <remote>` | {{t:cli.commands.repo.push.optionTo}} | {{t:cliReference.optionLabels.no}} | - |
| `--to-machine <machine>` | — | {{t:cliReference.optionLabels.no}} | - |
| `--provision <provider>` | {{t:cli.commands.repo.push.optionProvision}} | {{t:cliReference.optionLabels.no}} | - |
| `--checkpoint` | {{t:cli.commands.repo.down.checkpointOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.repo.push.optionForce}} | {{t:cliReference.optionLabels.no}} | - |
| `--bwlimit <limit>` | {{t:cli.commands.repo.push.optionBwlimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--delta-base <guid>` | {{t:cli.commands.repo.push.optionDeltaBase}} | {{t:cliReference.optionLabels.no}} | - |
| `--strategy <strategy>` | {{t:cli.commands.repo.push.optionStrategy}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-push-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- push a repo
- send a repository to another machine
- copy a repo to a server
- upload a repository to a machine
- replicate a repo elsewhere

**{{t:cliReference.cardLabels.for}}**

- push a repo
- send a repository to another machine

**{{t:cliReference.cardLabels.notFor}}**

- the repository should move to the other machine {{t:cliReference.cardLabels.useInstead}}: [`rdc repo migrate`](#cli-local-repo-migrate)
- an independent copy with a new identity is needed {{t:cliReference.cardLabels.useInstead}}: [`rdc repo fork`](#cli-local-repo-fork)


<a id="cli-local-repo-pull"></a>
### 6.26 pull

{{t:cli.commands.repo.pull.description}}

```bash
rdc repo pull <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--from <remote>` | {{t:cli.commands.repo.pull.optionFrom}} | {{t:cliReference.optionLabels.no}} | - |
| `--from-machine <machine>` | — | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.repo.pull.optionForce}} | {{t:cliReference.optionLabels.no}} | - |
| `--up` | {{t:cli.commands.repo.pull.optionUp}} | {{t:cliReference.optionLabels.no}} | - |
| `--bwlimit <limit>` | {{t:cli.commands.repo.push.optionBwlimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--delta-base <guid>` | {{t:cli.commands.repo.pull.optionDeltaBase}} | {{t:cliReference.optionLabels.no}} | - |
| `--strategy <strategy>` | {{t:cli.commands.repo.push.optionStrategy}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-pull-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- pull a repo
- fetch a repository from another machine
- copy a repo here
- get a repo from a remote machine
- download a repository

**{{t:cliReference.cardLabels.for}}**

- pull a repo
- fetch a repository from another machine

**{{t:cliReference.cardLabels.notFor}}**

- a point in time should be restored from a backup {{t:cliReference.cardLabels.useInstead}}: [`rdc backup restore`](#cli-local-backup-restore)


<a id="cli-local-repo-migrate"></a>
### 6.27 migrate

{{t:cli.commands.repo.migrate.description}}

```bash
rdc repo migrate <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <place>` | {{t:cli.commands.repo.migrate.optionTo}} | {{t:cliReference.optionLabels.yes}} | - |
| `--provision <provider>` | {{t:cli.commands.repo.migrate.optionProvision}} | {{t:cliReference.optionLabels.no}} | - |
| `--bwlimit <limit>` | {{t:cli.commands.repo.push.optionBwlimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--checkpoint` | {{t:cli.commands.repo.down.checkpointOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--delta-base <guid>` | {{t:cli.commands.repo.migrate.optionDeltaBase}} | {{t:cliReference.optionLabels.no}} | - |
| `--strategy <strategy>` | {{t:cli.commands.repo.migrate.optionStrategy}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-dns` | {{t:cli.commands.repo.migrate.optionSkipDns}} | {{t:cliReference.optionLabels.no}} | - |
| `--keep-source` | {{t:cli.commands.repo.migrate.optionKeepSource}} | {{t:cliReference.optionLabels.no}} | - |
| `--abandon` | {{t:cli.commands.repo.migrate.optionAbandon}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-migrate-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- migrate a repo
- move a repository to another machine
- move the app to a new machine
- relocate a repo to a new server
- transfer a repo with a short stop

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--local <paths...>` | {{t:cli.options.localPaths}} | {{t:cliReference.optionLabels.no}} | - |
| `--remote <path>` | {{t:cli.options.remotePath}} | {{t:cliReference.optionLabels.no}} | - |
| `--remote-file <path>` | {{t:cli.options.remoteFileUpload}} | {{t:cliReference.optionLabels.no}} | - |
| `--mirror` | {{t:cli.options.mirrorUpload}} | {{t:cliReference.optionLabels.no}} | - |
| `--verify` | {{t:cli.options.verifyChecksum}} | {{t:cliReference.optionLabels.no}} | - |
| `--confirm` | {{t:cli.options.confirmSync}} | {{t:cliReference.optionLabels.no}} | - |
| `--exclude <patterns...>` | {{t:cli.options.excludePatterns}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-repo-sync-download"></a>
#### download

{{t:cli.commands.repo.sync.download.description}}

```bash
rdc repo sync download <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--local <path>` | {{t:cli.options.localPath}} | {{t:cliReference.optionLabels.no}} | - |
| `--remote <path>` | {{t:cli.options.remotePath}} | {{t:cliReference.optionLabels.no}} | - |
| `--remote-file <path>` | {{t:cli.options.remoteFile}} | {{t:cliReference.optionLabels.no}} | - |
| `--mirror` | {{t:cli.options.mirrorDownload}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.options.forceMirror}} | {{t:cliReference.optionLabels.no}} | - |
| `--verify` | {{t:cli.options.verifyChecksum}} | {{t:cliReference.optionLabels.no}} | - |
| `--confirm` | {{t:cli.options.confirmSync}} | {{t:cliReference.optionLabels.no}} | - |
| `--exclude <patterns...>` | {{t:cli.options.excludePatterns}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-repo-sync-status"></a>
#### status

{{t:cli.commands.repo.sync.status.description}}

```bash
rdc repo sync status <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--local <path>` | {{t:cli.options.localPath}} | {{t:cliReference.optionLabels.no}} | - |
| `--remote <path>` | {{t:cli.options.remotePath}} | {{t:cliReference.optionLabels.no}} | - |
| `--remote-file <path>` | {{t:cli.options.remoteFile}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-repo-tunnel"></a>
### 6.29 tunnel

{{t:cli.commands.repo.tunnel.description}}

```bash
rdc repo tunnel <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-c, --container <name>` | {{t:cli.commands.repo.tunnel.containerOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--port <port>` | {{t:cli.commands.repo.tunnel.portOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--local <port>` | {{t:cli.commands.repo.tunnel.localOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--url-only` | {{t:cli.commands.repo.tunnel.urlOnlyOption}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-repo-secret"></a>
### 6.30 secret

{{t:cli.commands.repo.secret.description}}

<a id="cli-local-repo-secret-get"></a>
#### get

{{t:cli.commands.repo.secret.get.description}}

```bash
rdc repo secret get <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <KEY>` | {{t:cli.commands.repo.secret.keyOption}} | {{t:cliReference.optionLabels.yes}} | - |

<a id="cli-local-repo-secret-get-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- check a secret
- is a secret set
- which mode is the secret in
- show the secret mode
- verify a repo secret exists

**{{t:cliReference.cardLabels.for}}**

- check a secret
- is a secret set


<a id="cli-local-repo-secret-list"></a>
#### list

{{t:cli.commands.repo.secret.list.description}}

```bash
rdc repo secret list <ref>
```
<a id="cli-local-repo-secret-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- list secrets
- which secrets does the repo have
- show secret keys
- what secrets are set
- repo secret names

**{{t:cliReference.cardLabels.for}}**

- list secrets
- which secrets does the repo have


<a id="cli-local-repo-secret-set"></a>
#### set

{{t:cli.commands.repo.secret.set.description}}

```bash
rdc repo secret set <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <KEY>` | {{t:cli.commands.repo.secret.keyOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--value <value>` | {{t:cli.commands.repo.secret.valueOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--mode <mode>` | {{t:cli.commands.repo.secret.modeOption}} | {{t:cliReference.optionLabels.no}} | `file` |
| `--fork <policy>` | {{t:cli.commands.repo.secret.forkOption}} | {{t:cliReference.optionLabels.no}} | `none` |
| `--test-value <value>` | {{t:cli.commands.repo.secret.testValueOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--current <value>` | {{t:cli.commands.repo.secret.currentOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--rotate-secret` | {{t:cli.commands.repo.secret.rotateOption}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-repo-secret-unset"></a>
#### unset

{{t:cli.commands.repo.secret.unset.description}}

```bash
rdc repo secret unset <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key <KEY>` | {{t:cli.commands.repo.secret.keyOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--current <value>` | {{t:cli.commands.repo.secret.currentOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--rotate-secret` | {{t:cli.commands.repo.secret.rotateOption}} | {{t:cliReference.optionLabels.no}} | - |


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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--all` | {{t:cli.commands.repo.admin.archive.purge.allOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--kept-disks` | {{t:cli.commands.repo.admin.archive.purge.keptDisksOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-repo-admin-archive-restore"></a>
**restore:**

{{t:cli.commands.repo.admin.archive.restore.description}}

```bash
rdc repo admin archive restore <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--new-name <name>` | {{t:cli.options.newName}} | {{t:cliReference.optionLabels.no}} | - |


#### orphan

{{t:cli.commands.repo.admin.orphan.description}}

<a id="cli-local-repo-admin-orphan-list"></a>
**list:**

{{t:cli.commands.repo.admin.orphan.list.description}}

```bash
rdc repo admin orphan list <machine> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--executor-events <file>` | {{t:cli.commands.repo.admin.orphan.list.executorEventsOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-repo-admin-orphan-delete"></a>
**delete:**

{{t:cli.commands.repo.admin.orphan.delete.description}}

```bash
rdc repo admin orphan delete <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force-delete-mounted` | {{t:cli.commands.repo.admin.orphan.delete.forceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-repo-admin-orphan-adopt"></a>
**adopt:**

{{t:cli.commands.repo.admin.orphan.adopt.description}}

```bash
rdc repo admin orphan adopt <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--key-of <repository>` | {{t:cli.commands.repo.admin.orphan.adopt.keyOfOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--as <name>` | {{t:cli.commands.repo.admin.orphan.adopt.asOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-repo-admin-validate"></a>
#### validate

{{t:cli.commands.repo.admin.validate.description}}

```bash
rdc repo admin validate <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-admin-validate-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- validate a repository
- check repo integrity
- is the repo intact
- run integrity checks on a repo
- verify repository structure

**{{t:cliReference.cardLabels.for}}**

- validate a repository
- check repo integrity


<a id="cli-local-repo-admin-fsck"></a>
#### fsck

{{t:cli.commands.repo.admin.fsck.description}}

```bash
rdc repo admin fsck [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-admin-fsck-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- check config references
- fsck the repos
- find dangling config refs
- does the config match the machine
- verify config against objects

**{{t:cliReference.cardLabels.for}}**

- check config references
- fsck the repos


<a id="cli-local-repo-admin-ownership"></a>
#### ownership

{{t:cli.commands.repo.admin.ownership.description}}

```bash
rdc repo admin ownership <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--uid <uid>` | {{t:cli.commands.repo.admin.ownership.uidOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--root-owned` | {{t:cli.commands.repo.admin.ownership.rootOwnedOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.commands.repo.admin.ownership.dryRunOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--undo` | {{t:cli.commands.repo.admin.ownership.undoOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-admin-ownership-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- change repo ownership
- fix file ownership of a repo
- set the repository uid
- files are owned by the wrong user
- chown the repository

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-admin-autostart-enable-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- enable autostart
- start a repo at boot
- make repos come back after reboot
- turn on autostart for all
- autostart the repository

**{{t:cliReference.cardLabels.for}}**

- enable autostart
- start a repo at boot


<a id="cli-local-repo-admin-autostart-disable"></a>
**disable:**

{{t:cli.commands.repo.admin.autostart.disable.description}}

```bash
rdc repo admin autostart disable [ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-admin-autostart-disable-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- disable autostart
- stop a repo starting at boot
- turn off autostart for everything
- do not start this repo on reboot
- remove autostart

**{{t:cliReference.cardLabels.for}}**

- disable autostart
- stop a repo starting at boot


<a id="cli-local-repo-admin-autostart-list"></a>
**list:**

{{t:cli.commands.repo.admin.autostart.list.description}}

```bash
rdc repo admin autostart list [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-admin-autostart-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- which repos autostart
- list autostart repos
- what starts at boot
- show autostart repositories
- autostart status

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--template <name>` | {{t:cli.commands.repo.admin.template.apply.templateOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--file <path>` | {{t:cli.commands.repo.admin.template.fileOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-admin-template-apply-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- apply a template
- use a template on a repo
- set a repo up from a template
- initialize a repo from a template
- apply template files

**{{t:cliReference.cardLabels.for}}**

- apply a template
- use a template on a repo


<a id="cli-local-repo-promote"></a>
### 6.32 promote

{{t:cli.commands.repo.promote.description}}

```bash
rdc repo promote <fork-ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-promote-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- promote a fork
- make the fork production
- replace the parent with this fork
- go live with the fork
- swap the fork in as production

**{{t:cliReference.cardLabels.for}}**

- promote a fork
- make the fork production


<a id="cli-local-repo-logs"></a>
### 6.33 logs

{{t:cli.commands.repo.logs.description}}

```bash
rdc repo logs <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-c, --container <name>` | {{t:cli.commands.repo.logs.containerOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-f, --follow` | {{t:cli.commands.repo.logs.followOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--lines <n>` | {{t:cli.commands.repo.logs.linesOption}} | {{t:cliReference.optionLabels.no}} | `100` |
| `--timestamps` | {{t:cli.commands.repo.logs.timestampsOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-logs-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show repo logs
- container logs
- what is the app printing
- why is the app failing, show logs
- tail the logs

**{{t:cliReference.cardLabels.for}}**

- show repo logs
- container logs


<a id="cli-local-repo-exec"></a>
### 6.34 exec

{{t:cli.commands.repo.exec.description}}

```bash
rdc repo exec <ref> <cmd...> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-c, --container <name>` | {{t:cli.commands.repo.exec.containerOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-i, --interactive` | {{t:cli.commands.repo.exec.interactiveOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-u, --user <user>` | {{t:cli.commands.repo.exec.userOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-exec-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- run a command in a container
- exec in the repo
- open a shell in the container
- execute something inside the app
- run a command in the repository

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--device <cdi-name>` | {{t:cli.commands.repo.gpu.deviceOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--exclusive` | {{t:cli.commands.repo.gpu.grant.exclusiveOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-gpu-grant-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- give a repo a gpu
- grant a gpu
- allow the repo to use the gpu
- attach a CDI device
- enable gpu for an app

**{{t:cliReference.cardLabels.for}}**

- give a repo a gpu
- grant a gpu


<a id="cli-local-repo-gpu-revoke"></a>
#### revoke

{{t:cli.commands.repo.gpu.revoke.description}}

```bash
rdc repo gpu revoke <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--device <cdi-name>` | {{t:cli.commands.repo.gpu.deviceOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-gpu-revoke-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- take the gpu away from a repo
- revoke a gpu
- remove gpu access
- detach the CDI device
- stop the repo using the gpu

**{{t:cliReference.cardLabels.for}}**

- take the gpu away from a repo
- revoke a gpu


<a id="cli-local-repo-flows"></a>
### 6.36 flows

{{t:cli.commands.repo.flows.description}}

```bash
rdc repo flows <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--since <when>` | {{t:cli.commands.repo.rowsSinceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--until <when>` | {{t:cli.commands.repo.rowsUntilOption}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-flows-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show network flows
- what connections did the repo make
- recorded network traffic
- list repo flows
- who is the repo talking to

**{{t:cliReference.cardLabels.for}}**

- show network flows
- what connections did the repo make


<a id="cli-local-repo-opens"></a>
### 6.37 opens

{{t:cli.commands.repo.opens.description}}

```bash
rdc repo opens <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--since <when>` | {{t:cli.commands.repo.rowsSinceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--until <when>` | {{t:cli.commands.repo.rowsUntilOption}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-opens-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show file opens
- which files did the repo open
- recorded file access
- list opened files
- what files were touched

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--root` | {{t:cli.commands.repo.privilege.grant.rootOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--path <path>` | {{t:cli.commands.repo.privilege.grant.pathOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-privilege-grant-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- grant a privilege to a repo
- let the repo access a path
- give lifecycle more access
- allow root for up and down
- add a privilege grant

**{{t:cliReference.cardLabels.for}}**

- grant a privilege to a repo
- let the repo access a path


<a id="cli-local-repo-privilege-revoke"></a>
#### revoke

{{t:cli.commands.repo.privilege.revoke.description}}

```bash
rdc repo privilege revoke <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--root` | {{t:cli.commands.repo.privilege.revoke.rootOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--path <path>` | {{t:cli.commands.repo.privilege.revoke.pathOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-privilege-revoke-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- revoke a privilege
- remove a grant from a repo
- take away root access
- withdraw a path grant
- stop the extra reach

**{{t:cliReference.cardLabels.for}}**

- revoke a privilege
- remove a grant from a repo


<a id="cli-local-repo-privilege-show"></a>
#### show

{{t:cli.commands.repo.privilege.show.description}}

```bash
rdc repo privilege show <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-privilege-show-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show privileges
- what grants does the repo have
- display the lifecycle grant
- what can up and down reach
- list repo privileges

**{{t:cliReference.cardLabels.for}}**

- show privileges
- what grants does the repo have


<a id="cli-local-repo-freeze"></a>
### 6.39 freeze

{{t:cli.commands.repo.freeze.description}}

```bash
rdc repo freeze <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--maintenance-page` | {{t:cli.commands.repo.freeze.maintenancePageOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--max <duration>` | {{t:cli.commands.repo.freeze.maxOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-freeze-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- freeze a repo
- put a repo in maintenance
- stop writes to a repository
- serve a maintenance page
- pause writes

**{{t:cliReference.cardLabels.for}}**

- freeze a repo
- put a repo in maintenance


<a id="cli-local-repo-thaw"></a>
### 6.40 thaw

{{t:cli.commands.repo.thaw.description}}

```bash
rdc repo thaw <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-thaw-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- thaw a repo
- unfreeze a repository
- end the maintenance mode
- resume writes
- lift the freeze

**{{t:cliReference.cardLabels.for}}**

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <fork>` | {{t:cli.commands.repo.route.switch.toOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-route-switch-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- switch routes to a fork
- send traffic to a fork
- route the domain to a fork
- cut over to the fork
- switch the live route

**{{t:cliReference.cardLabels.for}}**

- switch routes to a fork
- send traffic to a fork


<a id="cli-local-repo-route-reset"></a>
#### reset

{{t:cli.commands.repo.route.reset.description}}

```bash
rdc repo route reset <parent> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-route-reset-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- reset routes
- point routes back to the parent
- undo a route switch
- send traffic to the original repo
- restore the original route

**{{t:cliReference.cardLabels.for}}**

- reset routes
- point routes back to the parent


<a id="cli-local-repo-import-check"></a>
### 6.42 import-check

{{t:cli.commands.repo.importCheck.description}}

```bash
rdc repo import-check [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.importCheck.optionMachine}} | {{t:cliReference.optionLabels.no}} | - |
| `--path <dir>` | {{t:cli.commands.repo.importCheck.optionPath}} | {{t:cliReference.optionLabels.no}} | - |
| `--to <machine>` | {{t:cli.commands.repo.importCheck.optionTo}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-repo-exact-browse"></a>
### 6.43 exact-browse

{{t:cli.commands.repo.exactBrowse.description}}

<a id="cli-local-repo-exact-browse-enable"></a>
#### enable

{{t:cli.commands.repo.exactBrowse.enable.description}}

```bash
rdc repo exact-browse enable <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-exact-browse-enable-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- turn exact browse on
- make the backup file list exact
- the backup listing does not match the restored files
- list exactly what a backup contains
- exact file list for snapshots

**{{t:cliReference.cardLabels.for}}**

- turn exact browse on
- make the backup file list exact

**{{t:cliReference.cardLabels.notFor}}**

- the files of a backup should be listed now {{t:cliReference.cardLabels.useInstead}}: [`rdc backup browse`](#cli-local-backup-browse)


<a id="cli-local-repo-exact-browse-disable"></a>
#### disable

{{t:cli.commands.repo.exactBrowse.disable.description}}

```bash
rdc repo exact-browse disable [ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-exact-browse-disable-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- turn exact browse off
- remove the disk key from kernel memory
- stop exact backup file lists
- turn exact browse off on the whole machine
- go back to the normal backup file list

**{{t:cliReference.cardLabels.for}}**

- turn exact browse off
- remove the disk key from kernel memory


<a id="cli-local-repo-exact-browse-status"></a>
#### status

{{t:cli.commands.repo.exactBrowse.status.description}}

```bash
rdc repo exact-browse status [ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-exact-browse-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- is exact browse on
- is the disk key still in memory
- which repositories have exact browse on
- where does the backup file list come from
- exact browse status

**{{t:cliReference.cardLabels.for}}**

- is exact browse on
- is the disk key still in memory


<a id="cli-local-repo-undelete"></a>
### 6.44 undelete

{{t:cli.commands.repo.undelete.description}}

```bash
rdc repo undelete <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--as <name>` | {{t:cli.commands.repo.undelete.asOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-undelete-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- bring back a deleted repository
- undo a repository delete
- the wrong app was deleted
- recover a repo that was removed yesterday
- undelete an app
- get the deleted app back

**{{t:cliReference.cardLabels.for}}**

- undo a repository delete
- bring back a deleted app

**{{t:cliReference.cardLabels.notFor}}**

- the machine does not keep it any more, or an earlier point in time is wanted {{t:cliReference.cardLabels.useInstead}}: [`rdc backup restore`](#cli-local-backup-restore)


<a id="cli-local-repo-deleted"></a>
### 6.45 deleted

{{t:cli.commands.repo.deleted.description}}

<a id="cli-local-repo-deleted-list"></a>
#### list

{{t:cli.commands.repo.deleted.list.description}}

```bash
rdc repo deleted list [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.deleted.list.machineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-deleted-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- which deleted repositories can come back
- list deleted apps
- until when is a deleted app kept
- what is still kept after a delete
- how much space do deleted repos take

**{{t:cliReference.cardLabels.for}}**

- what deleted repos can come back
- until when is a deleted app kept


<a id="cli-local-repo-own-port"></a>
### 6.46 own-port

{{t:cli.commands.repo.ownPort.description}}

```bash
rdc repo own-port <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--port <port>` | {{t:cli.commands.repo.ownPort.portOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--udp` | {{t:cli.commands.repo.ownPort.udpOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-repo-own-port-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- give the app its own port number
- why is an app on another port
- move the app back to its real port
- use the port from the label
- the database is served at the wrong port

**{{t:cliReference.cardLabels.for}}**

- give an app its own port
- an app is served at another port


---

<a id="cli-local-group-blueprint"></a>
## 7. {{t:cliReference.sectionTitles.blueprint}}

{{t:cli.commands.blueprint.description}}

<a id="cli-local-blueprint-list"></a>
### 7.1 list

{{t:cli.commands.blueprint.list.description}}

```bash
rdc blueprint list
```
<a id="cli-local-blueprint-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- which apps can be installed
- list the available apps
- is there a ready app for a website
- what can be installed with one command
- show the app catalogue

**{{t:cliReference.cardLabels.for}}**

- which apps can be installed
- list the available apps


<a id="cli-local-blueprint-show"></a>
### 7.2 show

{{t:cli.commands.blueprint.show.description}}

```bash
rdc blueprint show <app>
```
<a id="cli-local-blueprint-show-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- what does WordPress need
- show the app before the install
- which questions does the app ask
- how much memory does Uptime Kuma need
- details of an installable app

**{{t:cliReference.cardLabels.for}}**

- what does WordPress need
- show the app before the install


<a id="cli-local-blueprint-install"></a>
### 7.3 install

{{t:cli.commands.blueprint.install.description}}

```bash
rdc blueprint install <app> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.blueprint.install.machineOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--repo <name>` | {{t:cli.commands.blueprint.install.repoOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--size <size>` | {{t:cli.commands.blueprint.install.sizeOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--answer <id=value...>` | {{t:cli.commands.blueprint.install.answerOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--reach <state>` | {{t:cli.commands.blueprint.install.reachOption}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-blueprint-install-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- install WordPress on a server
- install an app
- set up Uptime Kuma on web1
- put a tested app on a machine
- a blog on the machine

**{{t:cliReference.cardLabels.for}}**

- install WordPress on a server
- install an app


<a id="cli-local-blueprint-publish"></a>
### 7.4 publish

{{t:cli.commands.blueprint.publish.description}}

```bash
rdc blueprint publish <ref>
```
<a id="cli-local-blueprint-publish-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- publish the app
- make WordPress public
- give the installed app an address
- open the app to the internet
- put the new blog online

**{{t:cliReference.cardLabels.for}}**

- publish the app
- make WordPress public


---

<a id="cli-local-group-job"></a>
## 8. {{t:cliReference.sectionTitles.job}}

{{t:cli.commands.job.description}}

<a id="cli-local-job-list"></a>
### 8.1 list

{{t:cli.commands.job.list.description}}

```bash
rdc job list [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.job.list.machineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--all` | {{t:cli.commands.job.list.allOption}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-job-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- what jobs are running
- list jobs
- show background jobs
- which detached jobs exist
- latest jobs on a machine

**{{t:cliReference.cardLabels.for}}**

- what jobs are running
- list jobs


<a id="cli-local-job-status"></a>
### 8.2 status

{{t:cli.commands.job.status.description}}

```bash
rdc job status <job-id> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.job.ticketMachineOption}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-job-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- is the job done
- job status
- show a job's state
- did the job finish
- check a background job

**{{t:cliReference.cardLabels.for}}**

- is the job done
- job status


<a id="cli-local-job-logs"></a>
### 8.3 logs

{{t:cli.commands.job.logs.description}}

```bash
rdc job logs <job-id> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.job.ticketMachineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-f, --follow` | {{t:cli.commands.job.logs.followOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--since-line <n>` | {{t:cli.commands.job.logs.sinceLineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-job-logs-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show job logs
- follow a job log
- what did the job print
- replay job output
- tail a background job

**{{t:cliReference.cardLabels.for}}**

- show job logs
- follow a job log


<a id="cli-local-job-cancel"></a>
### 8.4 cancel

{{t:cli.commands.job.cancel.description}}

```bash
rdc job cancel <job-id> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.job.ticketMachineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-job-cancel-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- cancel a job
- stop a detached job
- kill the running job
- abort a background job
- terminate the job

**{{t:cliReference.cardLabels.for}}**

- cancel a job
- stop a detached job


<a id="cli-local-job-gc"></a>
### 8.5 gc

{{t:cli.commands.job.gc.description}}

```bash
rdc job gc [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.yes}} | - |
| `--older-than <duration>` | {{t:cli.commands.job.gc.olderThanOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-job-gc-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- clean up old jobs
- remove finished jobs
- delete job logs
- garbage collect jobs
- free space from finished jobs

**{{t:cliReference.cardLabels.for}}**

- clean up old jobs
- remove finished jobs


<a id="cli-local-job-wait"></a>
### 8.6 wait

{{t:cli.commands.job.wait.description}}

```bash
rdc job wait <job-id> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.job.ticketMachineOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--timeout <duration>` | {{t:cli.commands.job.wait.timeoutOption}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-job-wait-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- wait for a job
- resume following a job
- block until the job finishes
- get the exit code of a job
- reattach to a detached job

**{{t:cliReference.cardLabels.for}}**

- wait for a job
- resume following a job


<a id="cli-local-job-dismiss"></a>
### 8.7 dismiss

{{t:cli.commands.job.dismiss.description}}

```bash
rdc job dismiss [job-id...] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--stale` | {{t:cli.commands.job.dismiss.staleOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--older-than <duration>` | {{t:cli.commands.job.dismiss.olderThanOption}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-job-dismiss-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- dismiss a job ticket
- forget a job locally
- give up on a lost job
- drop a ticket for a job that vanished
- clear job tickets from the local side

**{{t:cliReference.cardLabels.for}}**

- dismiss a job ticket
- forget a job locally


---

<a id="cli-local-group-incident"></a>
## 9. {{t:cliReference.sectionTitles.incident}}

{{t:cli.commands.incident.description}}

<a id="cli-local-incident-status"></a>
### 9.1 status

{{t:cli.commands.incident.status.description}}

```bash
rdc incident status [id]
```
<a id="cli-local-incident-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show incidents
- what incidents are open
- incident deadline clocks
- how long until the incident deadline
- list security incidents

**{{t:cliReference.cardLabels.for}}**

- show incidents
- what incidents are open


<a id="cli-local-incident-export"></a>
### 9.2 export

{{t:cli.commands.incident.export.description}}

```bash
rdc incident export <id> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--out <dir>` | {{t:cli.commands.incident.export.outOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--stage <stage>` | {{t:cli.commands.incident.export.stageOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--format <format>` | {{t:cli.commands.incident.export.formatOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.options.forceOutput}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-incident-declare"></a>
### 9.3 declare

{{t:cli.commands.incident.declare.description}}

```bash
rdc incident declare <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--since <when>` | {{t:cli.commands.repo.rowsSinceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--until <when>` | {{t:cli.commands.repo.rowsUntilOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--aware-at <when>` | {{t:cli.commands.incident.declare.awareAtOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--resume <id>` | {{t:cli.commands.incident.declare.resumeOption}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-incident-close"></a>
### 9.4 close

{{t:cli.commands.incident.close.description}}

```bash
rdc incident close <id>
```

---

<a id="cli-local-group-forensics"></a>
## 10. {{t:cliReference.sectionTitles.forensics}}

{{t:cli.commands.forensics.description}}

<a id="cli-local-forensics-verify"></a>
### 10.1 verify

{{t:cli.commands.forensics.verify.description}}

```bash
rdc forensics verify [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dir <path>` | {{t:cli.commands.forensics.verify.dirOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--report <file>` | {{t:cli.commands.forensics.verify.reportOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--id <report-id>` | {{t:cli.commands.forensics.verify.idOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--since <when>` | {{t:cli.commands.forensics.verify.sinceOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--until <when>` | {{t:cli.commands.forensics.verify.untilOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--machine-key <machine=hex>` | {{t:cli.commands.forensics.verify.machineKeyOption}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-forensics-level"></a>
### 10.2 level

{{t:cli.commands.forensics.level.description}}

```bash
rdc forensics level <ref> <level>
```
<a id="cli-local-forensics-level-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- set the forensic level
- turn on forensic capture
- change how much is recorded
- raise the capture level of a repo
- record file opens and flows for a repo

**{{t:cliReference.cardLabels.for}}**

- set the forensic level
- turn on forensic capture


---

<a id="cli-local-group-backup"></a>
## 11. {{t:cliReference.sectionTitles.backup}}

{{t:cli.commands.backup.description}}

<a id="cli-local-backup-browse"></a>
### 11.1 browse

{{t:cli.commands.backup.browse.description}}

```bash
rdc backup browse <repo-ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--path <subdir>` | {{t:cli.commands.backup.browse.optionPath}} | {{t:cliReference.optionLabels.no}} | - |
| `--depth <n>` | {{t:cli.commands.backup.browse.optionDepth}} | {{t:cliReference.optionLabels.no}} | - |
| `--limit <n>` | {{t:cli.commands.backup.browse.optionLimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--at <time|snapshot>` | {{t:cli.commands.backup.browse.optionAt}} | {{t:cliReference.optionLabels.no}} | - |
| `--from <storeId>` | {{t:cli.commands.backup.browse.optionFrom}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-browse-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- what files are in the backup
- browse a backup snapshot
- list files inside a snapshot
- look inside a stored backup
- show the files a repo contains

**{{t:cliReference.cardLabels.for}}**

- what files are in the backup
- browse a backup snapshot


<a id="cli-local-backup-cancel"></a>
### 11.2 cancel

{{t:cli.commands.backup.cancel.description}}

```bash
rdc backup cancel [strategy] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-cancel-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- stop the running backup
- cancel the backup
- abort a backup in progress
- kill the backup job on the machine
- a backup was started by mistake, stop it

**{{t:cliReference.cardLabels.for}}**

- stop the running backup
- cancel the backup


<a id="cli-local-backup-list"></a>
### 11.3 list

{{t:cli.commands.backup.list.description}}

```bash
rdc backup list [artifact-ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cliReference.optionLabels.no}} | - |
| `--path <subdir>` | {{t:cli.commands.backup.list.optionPath}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- what backups exist
- list backups on a machine
- show the backup artifacts
- which backups exist
- what can be restored from

**{{t:cliReference.cardLabels.for}}**

- what backups exist
- list backups on a machine

**{{t:cliReference.cardLabels.notFor}}**

- the snapshots in the cloud backup store are wanted, not the files that lie on one machine {{t:cliReference.cardLabels.useInstead}}: [`rdc backup manifests`](#cli-local-backup-manifests)


<a id="cli-local-backup-manifests"></a>
### 11.4 manifests

{{t:cli.commands.backup.manifests.description}}

```bash
rdc backup manifests [repo-ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--limit <n>` | {{t:cli.commands.backup.manifests.optionLimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--before <cursor>` | {{t:cli.commands.backup.manifests.optionBefore}} | {{t:cliReference.optionLabels.no}} | - |
| `--include-deleted` | {{t:cli.commands.backup.manifests.optionIncludeDeleted}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-manifests-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show backup manifests
- list snapshot manifests
- which snapshots are recorded on the server
- what snapshots does the server know
- list recorded backup snapshots

**{{t:cliReference.cardLabels.for}}**

- show backup manifests
- list snapshot manifests


<a id="cli-local-backup-restore"></a>
### 11.5 restore

{{t:cli.commands.backup.restore.description}}

```bash
rdc backup restore <artifact-ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--as <name>` | {{t:cli.commands.backup.restore.optionAs}} | {{t:cliReference.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cliReference.optionLabels.no}} | - |
| `--datastore <name>` | {{t:cli.commands.backup.restore.optionDatastore}} | {{t:cliReference.optionLabels.no}} | - |
| `--at <time>` | {{t:cli.commands.backup.restore.optionAt}} | {{t:cliReference.optionLabels.no}} | - |
| `--from <storeId>` | {{t:cli.commands.backup.restore.optionFrom}} | {{t:cliReference.optionLabels.no}} | - |
| `--any-stream` | {{t:cli.commands.backup.restore.optionAnyStream}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-seed` | {{t:cli.commands.backup.restore.optionNoSeed}} | {{t:cliReference.optionLabels.no}} | - |
| `--allow-unopenable` | {{t:cli.commands.backup.restore.optionAllowUnopenable}} | {{t:cliReference.optionLabels.no}} | - |
| `--salvage` | {{t:cli.commands.backup.restore.optionSalvage}} | {{t:cliReference.optionLabels.no}} | - |
| `--path <file-or-dir>` | {{t:cli.commands.backup.restore.optionPath}} | {{t:cliReference.optionLabels.no}} | - |
| `--to <dir>` | {{t:cli.commands.backup.restore.optionTo}} | {{t:cliReference.optionLabels.no}} | - |
| `--lineage <kind>` | {{t:cli.commands.backup.restore.optionLineage}} | {{t:cliReference.optionLabels.no}} | - |
| `--up` | {{t:cli.commands.backup.restore.optionUp}} | {{t:cliReference.optionLabels.no}} | - |
| `--health-window <seconds>` | {{t:cli.options.healthWindow}} | {{t:cliReference.optionLabels.no}} | - |
| `--health-timeout <seconds>` | {{t:cli.options.healthTimeout}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-restore-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- restore the backup
- bring a backup back as a repository
- recover a repo from a snapshot
- restore a backup onto another machine
- rebuild a repo from its backup
- get one deleted file back from a backup

**{{t:cliReference.cardLabels.for}}**

- restore the backup
- bring a backup back as a repository
- restore a single file from a backup


<a id="cli-local-backup-retention"></a>
### 11.6 retention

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--stream <id>` | {{t:cli.commands.backup.retention.optionStream}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-backup-retention-set"></a>
#### set

{{t:cli.commands.backup.retention.set.description}}

```bash
rdc backup retention set <repo-ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--keep-last <n>` | {{t:cli.commands.backup.retention.optionKeepLast}} | {{t:cliReference.optionLabels.no}} | - |
| `--keep-hourly <n>` | {{t:cli.commands.backup.retention.optionKeepHourly}} | {{t:cliReference.optionLabels.no}} | - |
| `--keep-daily <n>` | {{t:cli.commands.backup.retention.optionKeepDaily}} | {{t:cliReference.optionLabels.no}} | - |
| `--keep-weekly <n>` | {{t:cli.commands.backup.retention.optionKeepWeekly}} | {{t:cliReference.optionLabels.no}} | - |
| `--keep-monthly <n>` | {{t:cli.commands.backup.retention.optionKeepMonthly}} | {{t:cliReference.optionLabels.no}} | - |
| `--keep-yearly <n>` | {{t:cli.commands.backup.retention.optionKeepYearly}} | {{t:cliReference.optionLabels.no}} | - |
| `--keep-within <duration>` | {{t:cli.commands.backup.retention.optionKeepWithin}} | {{t:cliReference.optionLabels.no}} | - |
| `--stream <id>` | {{t:cli.commands.backup.retention.optionStream}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-backup-retention-preview"></a>
#### preview

{{t:cli.commands.backup.retention.preview.description}}

```bash
rdc backup retention preview <repo-ref>
```
<a id="cli-local-backup-retention-preview-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- what would retention delete
- preview the next backup sweep
- how much space will retention free
- which snapshots will be pruned
- dry run of backup retention

**{{t:cliReference.cardLabels.for}}**

- what would retention delete
- preview the next backup sweep


<a id="cli-local-backup-run"></a>
### 11.7 run

{{t:cli.commands.backup.run.description}}

```bash
rdc backup run [strategy] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cliReference.optionLabels.yes}} | - |
| `--repo <name>` | {{t:cli.commands.backup.run.optionRepo}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-run-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- back up now
- run a backup immediately
- take a backup of the repo
- start a backup right away
- make a backup before changing something
- secure a repository
- save the data of an app

**{{t:cliReference.cardLabels.for}}**

- back up now
- run a backup immediately


<a id="cli-local-backup-schedule"></a>
### 11.8 schedule

{{t:cli.commands.backup.schedule.description}}

```bash
rdc backup schedule [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cliReference.optionLabels.yes}} | - |
| `--dry-run` | {{t:cli.commands.backup.schedule.optionDryRun}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.backup.schedule.optionForce}} | {{t:cliReference.optionLabels.no}} | - |
| `--reset-failed` | {{t:cli.commands.backup.schedule.optionResetFailed}} | {{t:cliReference.optionLabels.no}} | - |
| `--adopt-origin` | {{t:cli.commands.backup.schedule.optionAdoptOrigin}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-schedule-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- install the backup schedule
- deploy scheduled backups to a machine
- turn on timed backups
- push the backup timers to the server
- make backups run automatically

**{{t:cliReference.cardLabels.for}}**

- install the backup schedule
- deploy scheduled backups to a machine


<a id="cli-local-backup-snapshot"></a>
### 11.9 snapshot

{{t:cli.commands.backup.snapshot.description}}

```bash
rdc backup snapshot <repo-ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--reseed` | {{t:cli.commands.backup.snapshot.optionReseed}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.commands.backup.snapshot.optionDryRun}} | {{t:cliReference.optionLabels.no}} | - |
| `--cold` | {{t:cli.commands.backup.snapshot.optionCold}} | {{t:cliReference.optionLabels.no}} | - |
| `--accept-identity-change` | {{t:cli.commands.backup.snapshot.optionAcceptIdentityChange}} | {{t:cliReference.optionLabels.no}} | - |
| `--bwlimit <rate>` | {{t:cli.commands.backup.snapshot.optionBwlimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--parallelism <n>` | {{t:cli.commands.backup.snapshot.optionParallelism}} | {{t:cliReference.optionLabels.no}} | - |
| `--read-bwlimit <rate>` | {{t:cli.commands.backup.snapshot.optionReadBwlimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--hash-parallelism <n>` | {{t:cli.commands.backup.snapshot.optionHashParallelism}} | {{t:cliReference.optionLabels.no}} | - |
| `--cpu-limit <percent>` | {{t:cli.commands.backup.snapshot.optionCpuLimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-snapshot-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- upload a snapshot to the store
- take an incremental backup snapshot
- snapshot to the backup store
- push a snapshot of the repo to backup storage
- create a store snapshot

**{{t:cliReference.cardLabels.for}}**

- upload a snapshot to the store
- take an incremental backup snapshot


<a id="cli-local-backup-status"></a>
### 11.10 status

{{t:cli.commands.backup.status.description}}

```bash
rdc backup status [strategy] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cliReference.optionLabels.yes}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- are the backups running
- show backup status
- did the scheduled backup run
- check the backup timers
- what is the backup state on this machine

**{{t:cliReference.cardLabels.for}}**

- are the backups running
- show backup status


<a id="cli-local-backup-store"></a>
### 11.11 store

{{t:cli.commands.backup.store.description}}

#### key

{{t:cli.commands.backup.store.key.description}}

<a id="cli-local-backup-store-key-set"></a>
**set:**

{{t:cli.commands.backup.store.key.set.description}}

```bash
rdc backup store key set <store> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--stdin` | {{t:cli.commands.backup.store.key.set.optionStdin}} | {{t:cliReference.optionLabels.no}} | - |
| `--key-id <value>` | {{t:cli.commands.backup.store.key.set.optionKeyId}} | {{t:cliReference.optionLabels.no}} | - |
| `--secret <value>` | {{t:cli.commands.backup.store.key.set.optionSecret}} | {{t:cliReference.optionLabels.no}} | - |
| `--api-token <value>` | {{t:cli.commands.backup.store.key.set.optionApiToken}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-store-key-set-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- save the delete key of our own bucket
- give the key that can delete old backups in our own storage
- change the delete key of a backup store
- add the Cloudflare token for the lock of our R2 bucket
- where does the key for cleaning up our own storage go

**{{t:cliReference.cardLabels.for}}**

- save the delete key of an own bucket
- let a clean-up delete in an own backup store

**{{t:cliReference.cardLabels.notFor}}**

- the token is for making machines at a cloud provider {{t:cliReference.cardLabels.useInstead}}: [`rdc provider add`](#cli-local-provider-add)


<a id="cli-local-backup-store-key-remove"></a>
**remove:**

{{t:cli.commands.backup.store.key.remove.description}}

```bash
rdc backup store key remove <store>
```
<a id="cli-local-backup-store-key-remove-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- remove the delete key of our own bucket
- forget the key of the backup store
- take the clean-up key out of the config
- delete the storage key from this config
- drop the saved R2 token of a store

**{{t:cliReference.cardLabels.for}}**

- remove the delete key of an own bucket
- forget the clean-up key of a backup store

**{{t:cliReference.cardLabels.notFor}}**

- the token of a cloud provider goes {{t:cliReference.cardLabels.useInstead}}: [`rdc provider remove`](#cli-local-provider-remove)


<a id="cli-local-backup-strategy"></a>
### 11.12 strategy

{{t:cli.commands.backup.strategy.description}}

<a id="cli-local-backup-strategy-set"></a>
#### set

{{t:cli.commands.backup.strategy.set.description}}

```bash
rdc backup strategy set <strategy> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--destination <name>` | {{t:cli.commands.backup.strategy.set.optionDestination}} | {{t:cliReference.optionLabels.no}} | - |
| `--target <storeId>` | {{t:cli.commands.backup.strategy.set.optionTarget}} | {{t:cliReference.optionLabels.no}} | - |
| `--replicate-from <storeId>` | {{t:cli.commands.backup.strategy.set.optionReplicateFrom}} | {{t:cliReference.optionLabels.no}} | - |
| `--cron <expression>` | {{t:cli.commands.backup.strategy.set.optionCron}} | {{t:cliReference.optionLabels.no}} | - |
| `--mode <mode>` | {{t:cli.commands.backup.strategy.set.optionMode}} | {{t:cliReference.optionLabels.no}} | - |
| `--bwlimit <limit>` | {{t:cli.commands.backup.strategy.set.optionBwlimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--read-bwlimit <limit>` | {{t:cli.commands.backup.strategy.set.optionReadBwlimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--cpu-limit <percent>` | {{t:cli.commands.backup.strategy.set.optionCpuLimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--include <repos>` | {{t:cli.commands.backup.strategy.set.optionInclude}} | {{t:cliReference.optionLabels.no}} | - |
| `--exclude <repos>` | {{t:cli.commands.backup.strategy.set.optionExclude}} | {{t:cliReference.optionLabels.no}} | - |
| `--include-forks` | {{t:cli.commands.backup.strategy.set.optionIncludeForks}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-include-forks` | {{t:cli.commands.backup.strategy.set.optionNoIncludeForks}} | {{t:cliReference.optionLabels.no}} | - |
| `--retention <spec>` | {{t:cli.commands.backup.strategy.set.optionRetention}} | {{t:cliReference.optionLabels.no}} | - |
| `--rpo <duration>` | {{t:cli.commands.backup.strategy.set.optionRpo}} | {{t:cliReference.optionLabels.no}} | - |
| `--repo-rpo <ref=duration>` | {{t:cli.commands.backup.strategy.set.optionRepoRpo}} | {{t:cliReference.optionLabels.no}} | - |
| `--repo-cell-size <ref=size>` | {{t:cli.commands.backup.strategy.set.optionRepoCellSize}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-estimate` | {{t:cli.commands.backup.strategy.set.optionNoEstimate}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.commands.backup.strategy.set.optionDryRun}} | {{t:cliReference.optionLabels.no}} | - |
| `--enable` | {{t:cli.commands.backup.strategy.set.optionEnable}} | {{t:cliReference.optionLabels.no}} | - |
| `--disable` | {{t:cli.commands.backup.strategy.set.optionDisable}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-strategy-set-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- create a backup strategy
- change how often backups run
- add a backup destination
- update a strategy
- set the backup retention

**{{t:cliReference.cardLabels.for}}**

- create a backup strategy
- change how often backups run


<a id="cli-local-backup-strategy-bind"></a>
#### bind

{{t:cli.commands.backup.strategy.bind.description}}

```bash
rdc backup strategy bind <strategy> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.yes}} | - |

<a id="cli-local-backup-strategy-bind-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- attach a backup strategy to a machine
- use this strategy on that machine
- bind a strategy
- apply a backup strategy to a server
- make a machine follow a strategy

**{{t:cliReference.cardLabels.for}}**

- attach a backup strategy to a machine
- use this strategy on that machine


<a id="cli-local-backup-strategy-unbind"></a>
#### unbind

{{t:cli.commands.backup.strategy.unbind.description}}

```bash
rdc backup strategy unbind <strategy> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.repo.machineOption}} | {{t:cliReference.optionLabels.yes}} | - |

<a id="cli-local-backup-strategy-unbind-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- detach a strategy from a machine
- stop backups on this machine
- unbind a backup strategy
- remove the strategy from the server
- machine should no longer use this strategy

**{{t:cliReference.cardLabels.for}}**

- detach a strategy from a machine
- stop backups on this machine


<a id="cli-local-backup-strategy-remove"></a>
#### remove

{{t:cli.commands.backup.strategy.remove.description}}

```bash
rdc backup strategy remove <strategy> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--destination <name>` | {{t:cli.commands.backup.strategy.remove.optionDestination}} | {{t:cliReference.optionLabels.no}} | - |
| `--unbind` | {{t:cli.commands.backup.strategy.remove.optionUnbind}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-strategy-remove-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- delete a backup strategy
- remove a backup destination
- drop this strategy
- get rid of a backup plan
- remove where backups are sent

**{{t:cliReference.cardLabels.for}}**

- delete a backup strategy
- remove a backup destination


<a id="cli-local-backup-strategy-list"></a>
#### list

{{t:cli.commands.backup.strategy.list.description}}

```bash
rdc backup strategy list
```
<a id="cli-local-backup-strategy-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- what backup strategies exist
- list backup strategies
- show the strategies
- which strategies are configured
- show all backup plans

**{{t:cliReference.cardLabels.for}}**

- what backup strategies exist
- list backup strategies


<a id="cli-local-backup-strategy-show"></a>
#### show

{{t:cli.commands.backup.strategy.show.description}}

```bash
rdc backup strategy show [strategy]
```
<a id="cli-local-backup-strategy-show-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show a backup strategy
- what does this strategy do
- display strategy details
- how is this strategy configured
- read the backup plan

**{{t:cliReference.cardLabels.for}}**

- show a backup strategy
- what does this strategy do


<a id="cli-local-backup-reconcile"></a>
### 11.13 reconcile

{{t:cli.commands.backup.reconcile.description}}

```bash
rdc backup reconcile [repo-ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.backup.reconcile.optionDryRun}} | {{t:cliReference.optionLabels.no}} | - |
| `--check` | {{t:cli.commands.backup.reconcile.optionCheck}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-reconcile-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- fix the backup storage numbers
- the stored bytes ledger is wrong
- reconcile backup usage with the store
- backup usage does not match the store
- reset the stored bytes ledger

**{{t:cliReference.cardLabels.for}}**

- fix the backup storage numbers
- the stored bytes ledger is wrong


<a id="cli-local-backup-usage"></a>
### 11.14 usage

{{t:cli.commands.backup.usage.description}}

```bash
rdc backup usage
```
<a id="cli-local-backup-usage-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- how much backup space is in use
- show the backup quota
- backup storage usage per repo
- is the backup limit near
- how big are the backups

**{{t:cliReference.cardLabels.for}}**

- how much backup space is in use
- show the backup quota


<a id="cli-local-backup-verify"></a>
### 11.15 verify

{{t:cli.commands.backup.verify.description}}

```bash
rdc backup verify <repo-ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--deep` | {{t:cli.commands.backup.verify.optionDeep}} | {{t:cliReference.optionLabels.no}} | - |
| `--store` | {{t:cli.commands.backup.verify.optionStore}} | {{t:cliReference.optionLabels.no}} | - |
| `--restore-test` | {{t:cli.commands.backup.verify.optionRestoreTest}} | {{t:cliReference.optionLabels.no}} | - |
| `--restore-to <machine>` | {{t:cli.commands.backup.verify.optionRestoreTo}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-verify-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- verify the backups
- is the backup intact
- check the anchor against the store
- is all backup data present
- validate backup integrity

**{{t:cliReference.cardLabels.for}}**

- verify the backups
- is the backup intact


<a id="cli-local-backup-snapshots"></a>
### 11.16 snapshots

{{t:cli.commands.backup.snapshots.description}}

<a id="cli-local-backup-snapshots-delete"></a>
#### delete

{{t:cli.commands.backup.snapshots.delete.description}}

```bash
rdc backup snapshots delete <repo-ref> <snapshot-id>
```

<a id="cli-local-backup-download"></a>
### 11.17 download

{{t:cli.commands.backup.download.description}}

```bash
rdc backup download [refs...] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <dir>` | {{t:cli.commands.backup.download.optionTo}} | {{t:cliReference.optionLabels.yes}} | - |
| `--all` | {{t:cli.commands.backup.download.optionAll}} | {{t:cliReference.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cliReference.optionLabels.no}} | - |
| `--include-forks` | {{t:cli.commands.backup.download.optionIncludeForks}} | {{t:cliReference.optionLabels.no}} | - |
| `--bwlimit <rate>` | {{t:cli.commands.backup.download.optionBwlimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--checkpoint` | {{t:cli.commands.repo.down.checkpointOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--retries <n>` | {{t:cli.commands.backup.download.optionRetries}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-verify` | {{t:cli.commands.backup.download.optionSkipVerify}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-space-check` | {{t:cli.commands.backup.download.optionSkipSpaceCheck}} | {{t:cliReference.optionLabels.no}} | - |
| `--store` | {{t:cli.commands.backup.download.optionStore}} | {{t:cliReference.optionLabels.no}} | - |
| `--at <time|snapshot>` | {{t:cli.commands.backup.download.optionAt}} | {{t:cliReference.optionLabels.no}} | - |
| `--from <storeId>` | {{t:cli.commands.backup.download.optionFrom}} | {{t:cliReference.optionLabels.no}} | - |
| `--update [file]` | {{t:cli.commands.backup.download.optionUpdate}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-backup-upload"></a>
### 11.18 upload

{{t:cli.commands.backup.upload.description}}

```bash
rdc backup upload <image-file> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--to <machine>` | {{t:cli.commands.backup.upload.optionTo}} | {{t:cliReference.optionLabels.yes}} | - |
| `--as <name>` | {{t:cli.commands.backup.upload.optionAs}} | {{t:cliReference.optionLabels.no}} | - |
| `--datastore <name>` | {{t:cli.commands.backup.upload.optionDatastore}} | {{t:cliReference.optionLabels.no}} | - |
| `--from-repo <name>` | {{t:cli.commands.backup.upload.optionFromRepo}} | {{t:cliReference.optionLabels.no}} | - |
| `--bwlimit <rate>` | {{t:cli.commands.backup.download.optionBwlimit}} | {{t:cliReference.optionLabels.no}} | - |
| `--retries <n>` | {{t:cli.commands.backup.download.optionRetries}} | {{t:cliReference.optionLabels.no}} | - |
| `--up` | {{t:cli.commands.backup.upload.optionUp}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-verify` | {{t:cli.commands.backup.upload.optionSkipVerify}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-backup-purge"></a>
### 11.19 purge

{{t:cli.commands.backup.purge.description}}

```bash
rdc backup purge [repo-ref] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--lineage <guid>` | {{t:cli.commands.backup.purge.optionLineage}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.options.dryRun}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |
| `--cancel` | {{t:cli.commands.backup.purge.optionCancel}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-backup-check"></a>
### 11.20 check

{{t:cli.commands.backup.check.description}}

```bash
rdc backup check <repo-ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--path <file>` | {{t:cli.commands.backup.check.optionPath}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-check-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- can the backup be opened
- test that a snapshot is restorable
- prove the backup passphrase works
- check a stored snapshot
- verify this backup can be restored

**{{t:cliReference.cardLabels.for}}**

- can the backup be opened
- test that a snapshot is restorable


<a id="cli-local-backup-repair"></a>
### 11.21 repair

{{t:cli.commands.backup.repair.description}}

```bash
rdc backup repair <repo-ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--dry-run` | {{t:cli.commands.backup.repair.optionDryRun}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-repair-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- the backup store lost data
- repair a damaged backup
- re-upload missing backup data
- fix corrupted data in the backup store
- backup verify found damage, repair it

**{{t:cliReference.cardLabels.for}}**

- the backup store lost data
- repair a damaged backup


<a id="cli-local-backup-toc-key"></a>
### 11.22 toc-key

{{t:cli.commands.backup.tocKey.description}}

<a id="cli-local-backup-toc-key-sync"></a>
#### sync

{{t:cli.commands.backup.tocKey.sync.description}}

```bash
rdc backup toc-key sync <repo-ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--replace` | {{t:cli.commands.backup.tocKey.sync.optionReplace}} | {{t:cliReference.optionLabels.no}} | - |
| `--dry-run` | {{t:cli.commands.backup.tocKey.sync.optionDryRun}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-backup-toc-key-sync-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- install the listing key
- sync the table of contents key
- backup browse cannot list files, fix the key
- replace the repo listing key
- push the toc key to the machine

**{{t:cliReference.cardLabels.for}}**

- install the listing key
- sync the table of contents key


<a id="cli-local-backup-churn"></a>
### 11.23 churn

{{t:cli.commands.backup.churn.description}}

```bash
rdc backup churn <repo-ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--samples <n>` | {{t:cli.commands.backup.churn.optionSamples}} | {{t:cliReference.optionLabels.no}} | - |
| `--interval <duration>` | {{t:cli.commands.backup.churn.optionInterval}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-backup-immutability"></a>
### 11.24 immutability

{{t:cli.commands.backup.immutability.description}}

<a id="cli-local-backup-immutability-show"></a>
#### show

{{t:cli.commands.backup.immutability.show.description}}

```bash
rdc backup immutability show
```
<a id="cli-local-backup-immutability-show-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- how long before a backup delete takes effect
- show the immutability window
- what is the delayed delete period
- is the backup protected from deletion
- show backup deletion delay

**{{t:cliReference.cardLabels.for}}**

- how long before a backup delete takes effect
- show the immutability window


<a id="cli-local-backup-immutability-set"></a>
#### set

{{t:cli.commands.backup.immutability.set.description}}

```bash
rdc backup immutability set <days>
```

<a id="cli-local-backup-undelete"></a>
### 11.25 undelete

{{t:cli.commands.backup.undelete.description}}

```bash
rdc backup undelete <snapshot-id>
```
<a id="cli-local-backup-undelete-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- undo a snapshot delete
- a snapshot was deleted by mistake
- cancel a pending backup deletion
- recover a snapshot marked for deletion
- stop the delayed delete

**{{t:cliReference.cardLabels.for}}**

- undo a snapshot delete
- a snapshot was deleted by mistake


---

<a id="cli-local-group-vscode"></a>
## 12. {{t:cliReference.sectionTitles.vscode}}

{{t:cli.commands.vscode.description}}

<a id="cli-local-vscode-connect"></a>
### 12.1 connect

{{t:cli.commands.vscode.connect.description}}

```bash
rdc vscode connect <target> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-f, --folder <path>` | {{t:cli.options.folder}} | {{t:cliReference.optionLabels.no}} | - |
| `--url-only` | {{t:cli.options.urlOnly}} | {{t:cliReference.optionLabels.no}} | - |
| `-n, --new-window` | {{t:cli.options.newWindow}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-env-setup` | {{t:cli.options.skipEnvSetup}} | {{t:cliReference.optionLabels.no}} | - |
| `--insiders` | {{t:cli.options.insiders}} | {{t:cliReference.optionLabels.no}} | - |
| `--browser` | {{t:cli.options.vscodeBrowser}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-open` | {{t:cli.options.vscodeNoOpen}} | {{t:cliReference.optionLabels.no}} | - |
| `--local <port>` | {{t:cli.commands.repo.tunnel.localOption}} | {{t:cliReference.optionLabels.no}} | - |
| `--server-provider <id>` | {{t:cli.options.vscodeServerProvider}} | {{t:cliReference.optionLabels.no}} | - |
| `--server-archive <file>` | {{t:cli.options.vscodeServerArchive}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-vscode-list"></a>
### 12.2 list

{{t:cli.commands.vscode.list.description}}

```bash
rdc vscode list
```

<a id="cli-local-vscode-cleanup"></a>
### 12.3 cleanup

{{t:cli.commands.vscode.cleanup.description}}

```bash
rdc vscode cleanup [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--all` | {{t:cli.options.cleanupAll}} | {{t:cliReference.optionLabels.no}} | - |
| `-c, --connection <name>` | {{t:cli.options.connectionName}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-vscode-check"></a>
### 12.4 check

{{t:cli.commands.vscode.check.description}}

```bash
rdc vscode check [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--insiders` | {{t:cli.options.insiders}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-vscode-serve"></a>
### 12.5 serve

{{t:cli.commands.vscode.serve.description}}

<a id="cli-local-vscode-serve-status"></a>
#### status

{{t:cli.commands.vscode.serve.status.description}}

```bash
rdc vscode serve status <target> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--server-provider <id>` | {{t:cli.options.vscodeServerProvider}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-vscode-serve-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- is vscode running
- vscode server status
- check the browser editor
- is the editor server up
- show vscode status

**{{t:cliReference.cardLabels.for}}**

- is vscode running
- vscode server status


<a id="cli-local-vscode-serve-stop"></a>
#### stop

{{t:cli.commands.vscode.serve.stop.description}}

```bash
rdc vscode serve stop <target> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--server-provider <id>` | {{t:cli.options.vscodeServerProvider}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-vscode-serve-stop-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- stop vscode
- shut down the browser editor
- turn off the vscode server
- stop serving the editor
- end the editor session

**{{t:cliReference.cardLabels.for}}**

- stop vscode
- shut down the browser editor


<a id="cli-local-vscode-expose"></a>
### 12.6 expose

{{t:cli.commands.vscode.expose.description}}

```bash
rdc vscode expose <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-vscode-expose-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- expose vscode
- open vscode in the browser
- publish the editor for a repo
- give vscode a public url
- share the editor

**{{t:cliReference.cardLabels.for}}**

- expose vscode
- open vscode in the browser


<a id="cli-local-vscode-unexpose"></a>
### 12.7 unexpose

{{t:cli.commands.vscode.unexpose.description}}

```bash
rdc vscode unexpose <ref> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-router-restart` | {{t:cli.options.skipRouterRestart}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-vscode-unexpose-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- unexpose vscode
- remove the public editor
- stop sharing vscode
- take the editor offline
- hide vscode

**{{t:cliReference.cardLabels.for}}**

- unexpose vscode
- remove the public editor


---

<a id="cli-local-group-term"></a>
## 13. {{t:cliReference.sectionTitles.term}}

{{t:cli.commands.term.description}}

<a id="cli-local-term-connect"></a>
### 13.1 connect

{{t:cli.commands.term.connect.description}}

```bash
rdc term connect <target> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-c, --command <cmd>` | {{t:cli.options.command}} | {{t:cliReference.optionLabels.no}} | - |
| `--external` | {{t:cli.options.external}} | {{t:cliReference.optionLabels.no}} | - |


---

<a id="cli-local-group-shortcuts"></a>
## 14. {{t:cliReference.sectionTitles.shortcuts}}

<a id="cli-local-shortcuts-run"></a>
### 14.1 run

{{t:cli.commands.shortcuts.run.description}}

```bash
rdc run
```

<a id="cli-local-shortcuts-trace"></a>
### 14.2 trace

{{t:cli.commands.shortcuts.trace.description}}

```bash
rdc trace
```

<a id="cli-local-shortcuts-cancel"></a>
### 14.3 cancel

{{t:cli.commands.shortcuts.cancel.description}}

```bash
rdc cancel
```

<a id="cli-local-shortcuts-retry"></a>
### 14.4 retry

{{t:cli.commands.shortcuts.retry.description}}

```bash
rdc retry
```

---

<a id="cli-local-group-auth"></a>
## 15. {{t:cliReference.sectionTitles.auth}}

{{t:cli.commands.auth.description}}

<a id="cli-local-auth-status"></a>
### 15.1 status

{{t:cli.commands.auth.status.description}}

```bash
rdc auth status
```

<a id="cli-local-auth-login"></a>
### 15.2 login

{{t:cli.commands.auth.login.description}}

```bash
rdc auth login [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-t, --token <source>` | {{t:cli.options.apiToken}} | {{t:cliReference.optionLabels.no}} | - |
| `--token-env <var>` | {{t:cli.commands.auth.login.optionTokenEnv}} | {{t:cliReference.optionLabels.no}} | - |
| `--password-stdin` | {{t:cli.commands.auth.login.optionPasswordStdin}} | {{t:cliReference.optionLabels.no}} | - |
| `--server <url>` | {{t:cli.options.serverUrl}} | {{t:cliReference.optionLabels.no}} | - |
| `--org <id>` | {{t:cli.commands.auth.login.optionOrg}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-auth-register"></a>
### 15.3 register

{{t:cli.commands.auth.register.description}}

```bash
rdc auth register [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--email <address>` | {{t:cli.commands.auth.register.optionEmail}} | {{t:cliReference.optionLabels.yes}} | - |
| `--server <url>` | {{t:cli.options.serverUrl}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-auth-logout"></a>
### 15.4 logout

{{t:cli.commands.auth.logout.description}}

```bash
rdc auth logout
```

<a id="cli-local-auth-token"></a>
### 15.5 token

{{t:cli.commands.auth.token.description}}

```bash
rdc auth token [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--json` | {{t:cli.commands.auth.token.jsonOption}} | {{t:cliReference.optionLabels.no}} | - |


---

<a id="cli-local-group-plan"></a>
## 16. {{t:cliReference.sectionTitles.plan}}

{{t:cli.commands.plan.description}}

<a id="cli-local-plan-status"></a>
### 16.1 status

{{t:cli.commands.plan.status.description}}

```bash
rdc plan status [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cliReference.optionLabels.no}} | - |
| `--all` | {{t:cli.commands.plan.status.optionAll}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-plan-status-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show the plan
- what is the subscription
- license state of a machine
- is this machine licensed
- plan and license status

**{{t:cliReference.cardLabels.for}}**

- show the plan
- what is the subscription


<a id="cli-local-plan-refresh"></a>
### 16.2 refresh

{{t:cli.commands.plan.refresh.description}}

```bash
rdc plan refresh [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.options.machine}} | {{t:cliReference.optionLabels.no}} | - |
| `--repo <ref>` | {{t:cli.options.repoRef}} | {{t:cliReference.optionLabels.no}} | - |
| `--adopt-origin` | {{t:cli.commands.plan.refresh.adoptOrigin}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-plan-refresh-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- refresh the license
- update licenses
- renew the plan licenses
- sync licenses from the account
- the license looks old

**{{t:cliReference.cardLabels.for}}**

- refresh the license
- update licenses


<a id="cli-local-plan-redeem"></a>
### 16.3 redeem

{{t:cli.commands.plan.redeem.description}}

```bash
rdc plan redeem <code>
```

<a id="cli-local-plan-retire"></a>
### 16.4 retire

{{t:cli.commands.plan.retire.description}}

```bash
rdc plan retire [guid] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.commands.plan.retire.optionForce}} | {{t:cliReference.optionLabels.no}} | - |
| `--expired` | {{t:cli.commands.plan.retire.optionExpired}} | {{t:cliReference.optionLabels.no}} | - |
| `--apply` | {{t:cli.commands.plan.retire.optionApply}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-plan-upgrade"></a>
### 16.5 upgrade

{{t:cli.commands.plan.upgrade.description}}

```bash
rdc plan upgrade [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--no-open` | {{t:cli.commands.plan.upgrade.optionNoOpen}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-plan-machines"></a>
### 16.6 machines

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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |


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

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--off` | {{t:cli.commands.plan.machines.extra.optionOff}} | {{t:cliReference.optionLabels.no}} | - |


---

<a id="cli-local-group-notices"></a>
## 17. {{t:cliReference.sectionTitles.notices}}

{{t:cli.commands.notices.description}}

<a id="cli-local-notices"></a>
```bash
rdc notices [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--all` | {{t:cli.commands.subscription.notices.optionAll}} | {{t:cliReference.optionLabels.no}} | - |
| `--unread` | {{t:cli.commands.subscription.notices.optionUnread}} | {{t:cliReference.optionLabels.no}} | - |
| `--mark-read` | {{t:cli.commands.subscription.notices.optionMarkRead}} | {{t:cliReference.optionLabels.no}} | - |


---

<a id="cli-local-group-vault"></a>
## 18. {{t:cliReference.sectionTitles.vault}}

{{t:cli.commands.vault.description}}

<a id="cli-local-vault-enable"></a>
### 18.1 enable

{{t:cli.commands.vault.enable.description}}

```bash
rdc vault enable [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--machine-secret <id>` | {{t:cli.commands.vault.enable.optionMachineSecret}} | {{t:cliReference.optionLabels.no}} | - |
| `--api-url <url>` | {{t:cli.options.serverUrl}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.vault.enable.optionForce}} | {{t:cliReference.optionLabels.no}} | - |
| `--upload-local` | {{t:cli.commands.vault.enable.optionUploadLocal}} | {{t:cliReference.optionLabels.no}} | - |
| `--reseal` | {{t:cli.commands.vault.enable.optionReseal}} | {{t:cliReference.optionLabels.no}} | - |
| `--config-id <id>` | {{t:cli.commands.vault.enable.optionConfigId}} | {{t:cliReference.optionLabels.no}} | - |
| `--name <name>` | {{t:cli.commands.vault.enable.optionName}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-vault-disable"></a>
### 18.2 disable

{{t:cli.commands.vault.disable.description}}

```bash
rdc vault disable [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--local` | {{t:cli.commands.vault.disable.optionLocal}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-vault-status"></a>
### 18.3 status

{{t:cli.commands.vault.status.description}}

```bash
rdc vault status
```

<a id="cli-local-vault-refresh"></a>
### 18.4 refresh

{{t:cli.commands.vault.refresh.description}}

```bash
rdc vault refresh
```

<a id="cli-local-vault-versions"></a>
### 18.5 versions

{{t:cli.commands.vault.versions.description}}

```bash
rdc vault versions [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--explain` | {{t:cli.commands.vault.versions.optionExplain}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-vault-restore"></a>
### 18.6 restore

{{t:cli.commands.vault.restore.description}}

```bash
rdc vault restore <version> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-y, --yes` | {{t:cli.options.yes}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-vault-rotate-key"></a>
### 18.7 rotate-key

{{t:cli.commands.vault.rotateKey.description}}

```bash
rdc vault rotate-key [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--api-url <url>` | {{t:cli.options.serverUrl}} | {{t:cliReference.optionLabels.no}} | - |


---

<a id="cli-local-group-provider"></a>
## 19. {{t:cliReference.sectionTitles.provider}}

{{t:cli.commands.provider.description}}

<a id="cli-local-provider-add"></a>
### 19.1 add

{{t:cli.commands.provider.add.description}}

```bash
rdc provider add <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--provider <source>` | {{t:cli.commands.provider.add.optionProvider}} | {{t:cliReference.optionLabels.no}} | - |
| `--source <source>` | {{t:cli.commands.provider.add.optionSource}} | {{t:cliReference.optionLabels.no}} | - |
| `--token-env <var>` | {{t:cli.commands.provider.add.optionTokenEnv}} | {{t:cliReference.optionLabels.no}} | - |
| `--region <region>` | {{t:cli.commands.provider.add.optionRegion}} | {{t:cliReference.optionLabels.no}} | - |
| `--type <type>` | {{t:cli.commands.provider.add.optionInstanceType}} | {{t:cliReference.optionLabels.no}} | - |
| `--image <image>` | {{t:cli.commands.provider.add.optionImage}} | {{t:cliReference.optionLabels.no}} | - |
| `--ssh-user <user>` | {{t:cli.commands.provider.add.optionSshUser}} | {{t:cliReference.optionLabels.no}} | - |
| `--resource <type>` | {{t:cli.commands.provider.add.optionResource}} | {{t:cliReference.optionLabels.no}} | - |
| `--label-attr <attr>` | {{t:cli.commands.provider.add.optionLabelAttr}} | {{t:cliReference.optionLabels.no}} | - |
| `--region-attr <attr>` | {{t:cli.commands.provider.add.optionRegionAttr}} | {{t:cliReference.optionLabels.no}} | - |
| `--size-attr <attr>` | {{t:cli.commands.provider.add.optionSizeAttr}} | {{t:cliReference.optionLabels.no}} | - |
| `--image-attr <attr>` | {{t:cli.commands.provider.add.optionImageAttr}} | {{t:cliReference.optionLabels.no}} | - |
| `--ipv4-output <attr>` | {{t:cli.commands.provider.add.optionIpv4Output}} | {{t:cliReference.optionLabels.no}} | - |
| `--ipv6-output <attr>` | {{t:cli.commands.provider.add.optionIpv6Output}} | {{t:cliReference.optionLabels.no}} | - |
| `--ssh-key-attr <attr>` | {{t:cli.commands.provider.add.optionSshKeyAttr}} | {{t:cliReference.optionLabels.no}} | - |
| `--ssh-key-format <format>` | {{t:cli.commands.provider.add.optionSshKeyFormat}} | {{t:cliReference.optionLabels.no}} | - |
| `--ssh-key-resource <type>` | {{t:cli.commands.provider.add.optionSshKeyResource}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-provider-add-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- add a cloud provider
- connect a provider
- register a cloud account
- configure a provider
- set up a provider for provisioning

**{{t:cliReference.cardLabels.for}}**

- add a cloud provider
- connect a provider


<a id="cli-local-provider-list"></a>
### 19.2 list

{{t:cli.commands.provider.list.description}}

```bash
rdc provider list
```
<a id="cli-local-provider-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- list providers
- which cloud providers are configured
- show the providers
- what providers exist
- configured cloud accounts

**{{t:cliReference.cardLabels.for}}**

- list providers
- which cloud providers are configured


<a id="cli-local-provider-remove"></a>
### 19.3 remove

{{t:cli.commands.provider.remove.description}}

```bash
rdc provider remove <name>
```
<a id="cli-local-provider-remove-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- remove a cloud provider
- delete a provider
- forget a provider
- disconnect a cloud account
- drop a provider config

**{{t:cliReference.cardLabels.for}}**

- remove a cloud provider
- delete a provider


---

<a id="cli-local-group-server"></a>
## 20. {{t:cliReference.sectionTitles.server}}

{{t:cli.commands.server.description}}

<a id="cli-local-server-install"></a>
### 20.1 install

{{t:cli.commands.server.install.description}}

```bash
rdc server install [machine] [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--ip <address>` | {{t:cli.commands.server.install.optionIp}} | {{t:cliReference.optionLabels.no}} | - |
| `--user <name>` | {{t:cli.commands.server.install.optionUser}} | {{t:cliReference.optionLabels.no}} | - |
| `--port <port>` | {{t:cli.commands.server.install.optionPort}} | {{t:cliReference.optionLabels.no}} | - |
| `--name <name>` | {{t:cli.commands.server.install.optionName}} | {{t:cliReference.optionLabels.no}} | - |
| `--domain <host>` | {{t:cli.commands.server.install.optionDomain}} | {{t:cliReference.optionLabels.no}} | - |
| `--store-domain <host>` | {{t:cli.commands.server.install.optionStoreDomain}} | {{t:cliReference.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.server.install.optionRepo}} | {{t:cliReference.optionLabels.no}} | - |
| `--size <size>` | {{t:cli.commands.server.install.optionSize}} | {{t:cliReference.optionLabels.no}} | - |
| `--owner <email>` | {{t:cli.commands.server.install.optionOwner}} | {{t:cliReference.optionLabels.no}} | - |
| `--tls <method>` | {{t:cli.commands.server.install.optionTls}} | {{t:cliReference.optionLabels.no}} | - |
| `--cf-token <token>` | {{t:cli.commands.server.install.optionCfToken}} | {{t:cliReference.optionLabels.no}} | - |
| `--cert-email <email>` | {{t:cli.commands.server.install.optionCertEmail}} | {{t:cliReference.optionLabels.no}} | - |
| `--tls-cert <file>` | {{t:cli.commands.server.install.optionTlsCert}} | {{t:cliReference.optionLabels.no}} | - |
| `--tls-key <file>` | {{t:cli.commands.server.install.optionTlsKey}} | {{t:cliReference.optionLabels.no}} | - |
| `--tls-ca <file>` | {{t:cli.commands.server.install.optionTlsCa}} | {{t:cliReference.optionLabels.no}} | - |
| `--licence <mode>` | {{t:cli.commands.server.install.optionLicence}} | {{t:cliReference.optionLabels.no}} | - |
| `--cert <file>` | {{t:cli.commands.server.install.optionCert}} | {{t:cliReference.optionLabels.no}} | - |
| `--image <ref>` | {{t:cli.commands.server.install.optionImage}} | {{t:cliReference.optionLabels.no}} | - |
| `--image-file <tar>` | {{t:cli.commands.server.install.optionImageFile}} | {{t:cliReference.optionLabels.no}} | - |
| `--local-image` | {{t:cli.commands.server.install.optionLocalImage}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-dns-wait` | {{t:cli.commands.server.install.optionNoDnsWait}} | {{t:cliReference.optionLabels.no}} | - |
| `--offline` | {{t:cli.commands.server.install.optionOffline}} | {{t:cliReference.optionLabels.no}} | - |
| `--bundle <dir>` | {{t:cli.commands.server.install.optionBundle}} | {{t:cliReference.optionLabels.no}} | - |
| `--signer <fingerprint>` | {{t:cli.commands.server.install.optionSigner}} | {{t:cliReference.optionLabels.no}} | - |
| `--ai <choice>` | {{t:cli.commands.server.install.optionAi}} | {{t:cliReference.optionLabels.no}} | - |
| `--ai-slots <n>` | {{t:cli.commands.server.install.optionAiSlots}} | {{t:cliReference.optionLabels.no}} | - |
| `--ai-ctx <tokens>` | {{t:cli.commands.server.install.optionAiCtx}} | {{t:cliReference.optionLabels.no}} | - |
| `--ai-kv <type>` | {{t:cli.commands.server.install.optionAiKv}} | {{t:cliReference.optionLabels.no}} | - |
| `--bws-project <id>` | {{t:cli.commands.server.install.optionBwsProject}} | {{t:cliReference.optionLabels.no}} | - |
| `--rotate` | {{t:cli.commands.server.install.optionRotate}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.commands.server.install.optionYes}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-server-status"></a>
### 20.2 status

{{t:cli.commands.server.status.description}}

```bash
rdc server status <domain> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-m, --machine <name>` | {{t:cli.commands.server.optionMachine}} | {{t:cliReference.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.server.optionRepo}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-server-backup"></a>
### 20.3 backup

{{t:cli.commands.server.backup.description}}

```bash
rdc server backup <domain> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--out <file>` | {{t:cli.commands.server.backup.optionOut}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.options.forceOutput}} | {{t:cliReference.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.server.optionMachine}} | {{t:cliReference.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.server.optionRepo}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-server-upgrade"></a>
### 20.4 upgrade

{{t:cli.commands.server.upgrade.description}}

```bash
rdc server upgrade <domain> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--image <ref>` | {{t:cli.commands.server.install.optionImage}} | {{t:cliReference.optionLabels.no}} | - |
| `--image-file <tar>` | {{t:cli.commands.server.install.optionImageFile}} | {{t:cliReference.optionLabels.no}} | - |
| `--local-image` | {{t:cli.commands.server.install.optionLocalImage}} | {{t:cliReference.optionLabels.no}} | - |
| `--bundle <dir>` | {{t:cli.commands.server.upgrade.optionBundle}} | {{t:cliReference.optionLabels.no}} | - |
| `--signer <fingerprint>` | {{t:cli.commands.server.install.optionSigner}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.commands.server.upgrade.optionForce}} | {{t:cliReference.optionLabels.no}} | - |
| `-y, --yes` | {{t:cli.commands.server.install.optionYes}} | {{t:cliReference.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.server.optionMachine}} | {{t:cliReference.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.server.optionRepo}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-server-bundle"></a>
### 20.5 bundle

{{t:cli.commands.server.bundle.description}}

```bash
rdc server bundle [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--out <dir>` | {{t:cli.commands.server.bundle.optionOut}} | {{t:cliReference.optionLabels.yes}} | - |
| `--arch <arch>` | {{t:cli.commands.server.bundle.optionArch}} | {{t:cliReference.optionLabels.no}} | `amd64` |
| `--tag <tag>` | {{t:cli.commands.server.bundle.optionTag}} | {{t:cliReference.optionLabels.no}} | - |
| `--image <ref>` | {{t:cli.commands.server.bundle.optionImage}} | {{t:cliReference.optionLabels.no}} | - |
| `--with-cli <platforms>` | {{t:cli.commands.server.bundle.optionWithCli}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-models` | {{t:cli.commands.server.bundle.optionNoModels}} | {{t:cliReference.optionLabels.no}} | - |
| `--no-ai` | {{t:cli.commands.server.bundle.optionNoAi}} | {{t:cliReference.optionLabels.no}} | - |
| `--ai-model <id:quant>` | {{t:cli.commands.server.bundle.optionAiModel}} | {{t:cliReference.optionLabels.no}} | - |
| `--ai-for-vram <GB>` | {{t:cli.commands.server.bundle.optionAiForVram}} | {{t:cliReference.optionLabels.no}} | - |
| `--force` | {{t:cli.options.forceOutput}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-server-cert"></a>
### 20.6 cert

{{t:cli.commands.server.cert.description}}

<a id="cli-local-server-cert-apply"></a>
#### apply

{{t:cli.commands.server.licence.description}}

```bash
rdc server cert apply <domain> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--cert <file>` | {{t:cli.commands.server.install.optionCert}} | {{t:cliReference.optionLabels.no}} | - |
| `-m, --machine <name>` | {{t:cli.commands.server.optionMachine}} | {{t:cliReference.optionLabels.no}} | - |
| `--repo <name>` | {{t:cli.commands.server.optionRepo}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-server-cert-mint"></a>
#### mint

{{t:cli.commands.server.licence.mint.description}}

```bash
rdc server cert mint [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--request <file>` | {{t:cli.commands.server.licence.mint.optionRequest}} | {{t:cliReference.optionLabels.yes}} | - |
| `--out <file>` | {{t:cli.commands.server.licence.mint.optionOut}} | {{t:cliReference.optionLabels.yes}} | - |
| `--force` | {{t:cli.options.forceOutput}} | {{t:cliReference.optionLabels.no}} | - |


---

<a id="cli-local-group-update"></a>
## 21. {{t:cliReference.sectionTitles.update}}

{{t:cli.commands.update.description}}

<a id="cli-local-update"></a>
```bash
rdc update [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.commands.update.force}} | {{t:cliReference.optionLabels.no}} | - |
| `--check-only` | {{t:cli.commands.update.checkOnly}} | {{t:cliReference.optionLabels.no}} | - |
| `--rollback` | {{t:cli.commands.update.rollback}} | {{t:cliReference.optionLabels.no}} | - |
| `--status` | {{t:cli.commands.update.statusDescription}} | {{t:cliReference.optionLabels.no}} | - |
| `--channel <channel>` | {{t:cli.commands.update.channelDescription}} | {{t:cliReference.optionLabels.no}} | - |


---

<a id="cli-local-group-preview"></a>
## 22. {{t:cliReference.sectionTitles.preview}}

{{t:cli.commands.preview.description}}

<a id="cli-local-preview-use"></a>
### 22.1 use

{{t:cli.commands.preview.use.description}}

```bash
rdc preview use <name> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--accept-format-change` | {{t:cli.commands.preview.use.acceptFormatChange}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-preview-leave"></a>
### 22.2 leave

{{t:cli.commands.preview.leave.description}}

```bash
rdc preview leave [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--machine <name>` | {{t:cli.commands.preview.leave.machine}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-preview-status"></a>
### 22.3 status

{{t:cli.commands.preview.status.description}}

```bash
rdc preview status
```

---

<a id="cli-local-group-legal"></a>
## 23. {{t:cliReference.sectionTitles.legal}}

{{t:cli.commands.legal.groupDescription}}

<a id="cli-local-legal-terms"></a>
### 23.1 terms

{{t:cli.commands.legal.description}}

```bash
rdc legal terms [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--json` | {{t:cli.options.json}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-legal-terms-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show the terms
- which terms were accepted
- what is the terms version
- show legal documents
- terms of service acceptance

**{{t:cliReference.cardLabels.for}}**

- show the terms
- which terms were accepted


<a id="cli-local-legal-credits"></a>
### 23.2 credits

{{t:cli.commands.credits.description}}

```bash
rdc legal credits [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--licenses` | {{t:cli.options.licenses}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-legal-credits-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show third party licenses
- what open source is used
- show attributions
- license compliance info
- credits for dependencies

**{{t:cliReference.cardLabels.for}}**

- show third party licenses
- what open source is used


---

<a id="cli-local-group-version"></a>
## 24. {{t:cliReference.sectionTitles.version}}

{{t:cli.commands.version.description}}

<a id="cli-local-version"></a>
```bash
rdc version [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--json` | {{t:cli.options.json}} | {{t:cliReference.optionLabels.no}} | - |


---

<a id="cli-local-group-doctor"></a>
## 25. {{t:cliReference.sectionTitles.doctor}}

{{t:cli.commands.doctor.description}}

<a id="cli-local-doctor"></a>
```bash
rdc doctor
```

---

<a id="cli-local-group-advisory"></a>
## 26. {{t:cliReference.sectionTitles.advisory}}

{{t:cli.commands.advisory.description}}

<a id="cli-local-advisory-list"></a>
### 26.1 list

{{t:cli.commands.advisory.list.description}}

```bash
rdc advisory list
```
<a id="cli-local-advisory-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- what advisories are there
- list security advisories
- show all curated advisories
- are there any known advisories
- which advisories exist

**{{t:cliReference.cardLabels.for}}**

- what advisories are there
- list security advisories


<a id="cli-local-advisory-show"></a>
### 26.2 show

{{t:cli.commands.advisory.show.description}}

```bash
rdc advisory show <advisory-id>
```
<a id="cli-local-advisory-show-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show this advisory
- what does advisory say
- explain one advisory
- read the advisory details
- what is the fix for this advisory

**{{t:cliReference.cardLabels.for}}**

- show this advisory
- what does advisory say


<a id="cli-local-advisory-check"></a>
### 26.3 check

{{t:cli.commands.advisory.check.description}}

```bash
rdc advisory check <advisory-id> [repo-ref...]
```
<a id="cli-local-advisory-check-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- is this setup affected by this advisory
- check the repos against an advisory
- is any repository vulnerable to this advisory
- scan repositories for an advisory
- which of the repos does this advisory hit

**{{t:cliReference.cardLabels.for}}**

- is this setup affected by this advisory
- check the repos against an advisory


<a id="cli-local-advisory-import"></a>
### 26.4 import

{{t:cli.commands.advisory.import.description}}

```bash
rdc advisory import <file>
```

---

<a id="cli-local-group-stack"></a>
## 27. {{t:cliReference.sectionTitles.stack}}

{{t:cli.commands.stack.description}}

<a id="cli-local-stack-propose"></a>
### 27.1 propose

{{t:cli.commands.stack.propose.description}}

```bash
rdc stack propose <repo-ref>
```
<a id="cli-local-stack-propose-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- propose stack labels
- suggest labels for the containers
- label the stack
- what stack labels fit this repo
- generate stack labels

**{{t:cliReference.cardLabels.for}}**

- propose stack labels
- suggest labels for the containers


---

<a id="cli-local-group-feedback"></a>
## 28. {{t:cliReference.sectionTitles.feedback}}

{{t:cli.commands.feedback.description}}

<a id="cli-local-feedback-list"></a>
### 28.1 list

{{t:cli.commands.feedback.list.description}}

```bash
rdc feedback list [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--status <list>` | {{t:cli.commands.feedback.list.optionStatus}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-feedback-list-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- list the feedback reports
- what feedback was sent
- show feedback status
- which reports are open
- feedback history

**{{t:cliReference.cardLabels.for}}**

- list the feedback reports
- what feedback was sent


<a id="cli-local-feedback-report"></a>
### 28.2 report

{{t:cli.commands.feedback.report.description}}

```bash
rdc feedback report [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--last` | {{t:cli.commands.feedback.report.optionLast}} | {{t:cliReference.optionLabels.no}} | - |
| `--command <n>` | {{t:cli.commands.feedback.report.optionCommand}} | {{t:cliReference.optionLabels.no}} | - |
| `--list-recent` | {{t:cli.commands.feedback.report.optionListRecent}} | {{t:cliReference.optionLabels.no}} | - |
| `--kind <kind>` | {{t:cli.commands.feedback.report.optionKind}} | {{t:cliReference.optionLabels.no}} | - |
| `--message <text>` | {{t:cli.commands.feedback.report.optionMessage}} | {{t:cliReference.optionLabels.no}} | - |

<a id="cli-local-feedback-report-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- send feedback
- report a problem
- file a bug report
- tell the team about an issue
- submit a feedback report

**{{t:cliReference.cardLabels.for}}**

- send feedback
- report a problem


<a id="cli-local-feedback-show"></a>
### 28.3 show

{{t:cli.commands.feedback.show.description}}

```bash
rdc feedback show <id>
```
<a id="cli-local-feedback-show-card"></a>

**{{t:cliReference.cardLabels.questions}}**

- show a feedback report
- read one report
- what did the report say
- open a feedback report
- details of a feedback report

**{{t:cliReference.cardLabels.for}}**

- show a feedback report
- read one report


---

<a id="cli-local-group-tools"></a>
## 29. {{t:cliReference.sectionTitles.tools}}

{{t:cli.commands.tools.description}}

<a id="cli-local-tools-install"></a>
### 29.1 install

{{t:cli.commands.tools.install.description}}

```bash
rdc tools install <tool> [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.commands.tools.install.optionForce}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-tools-list"></a>
### 29.2 list

{{t:cli.commands.tools.list.description}}

```bash
rdc tools list
```

---

<a id="cli-local-group-ops"></a>
## 30. {{t:cliReference.sectionTitles.ops}}

{{t:cli.commands.ops.description}}

<a id="cli-local-ops-up"></a>
### 30.1 up

{{t:cli.commands.ops.up.description}}

```bash
rdc ops up [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--force` | {{t:cli.options.opsForce}} | {{t:cliReference.optionLabels.no}} | - |
| `--parallel` | {{t:cli.options.opsParallel}} | {{t:cliReference.optionLabels.no}} | - |
| `--basic` | {{t:cli.options.opsBasic}} | {{t:cliReference.optionLabels.no}} | - |
| `--lite` | {{t:cli.options.opsLite}} | {{t:cliReference.optionLabels.no}} | - |
| `--skip-orchestration` | {{t:cli.options.opsSkipOrchestration}} | {{t:cliReference.optionLabels.no}} | - |
| `--backend <backend>` | {{t:cli.options.opsBackend}} | {{t:cliReference.optionLabels.no}} | - |
| `--os <name>` | {{t:cli.options.opsOS}} | {{t:cliReference.optionLabels.no}} | - |
| `--windows <ids>` | {{t:cli.options.opsWindows}} | {{t:cliReference.optionLabels.no}} | - |
| `--discard-snapshots <vms>` | {{t:cli.options.opsDiscardSnapshots}} | {{t:cliReference.optionLabels.no}} | - |
| `--discard-disks <vms>` | {{t:cli.options.opsDiscardDisks}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-ops-down"></a>
### 30.2 down

{{t:cli.commands.ops.down.description}}

```bash
rdc ops down [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--backend <backend>` | {{t:cli.options.opsBackend}} | {{t:cliReference.optionLabels.no}} | - |
| `--discard-snapshots <vms>` | {{t:cli.options.opsDiscardSnapshots}} | {{t:cliReference.optionLabels.no}} | - |
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-ops-status"></a>
### 30.3 status

{{t:cli.commands.ops.status.description}}

```bash
rdc ops status [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--backend <backend>` | {{t:cli.options.opsBackend}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-ops-ssh"></a>
### 30.4 ssh

{{t:cli.commands.ops.ssh.description}}

```bash
rdc ops ssh [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--vm-id <id>` | {{t:cli.options.vmId}} | {{t:cliReference.optionLabels.yes}} | - |
| `-c, --command <cmd>` | {{t:cli.options.command}} | {{t:cliReference.optionLabels.no}} | - |
| `--backend <backend>` | {{t:cli.options.opsBackend}} | {{t:cliReference.optionLabels.no}} | - |
| `--user <user>` | {{t:cli.options.opsSSHUser}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-ops-setup"></a>
### 30.5 setup

{{t:cli.commands.ops.setup.description}}

```bash
rdc ops setup [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--debug` | {{t:cli.options.debug}} | {{t:cliReference.optionLabels.no}} | - |


<a id="cli-local-ops-check"></a>
### 30.6 check

{{t:cli.commands.ops.check.description}}

```bash
rdc ops check
```

---

<a id="cli-local-group-serve"></a>
## 31. {{t:cliReference.sectionTitles.serve}}

{{t:cli.commands.serve.description}}

<a id="cli-local-serve"></a>
```bash
rdc serve [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `-p, --port <port>` | {{t:cli.commands.serve.optionPort}} | {{t:cliReference.optionLabels.no}} | `8080` |
| `--host <host>` | {{t:cli.commands.serve.optionHost}} | {{t:cliReference.optionLabels.no}} | - |
| `--tls-cert <path>` | {{t:cli.commands.serve.optionTlsCert}} | {{t:cliReference.optionLabels.no}} | - |
| `--tls-key <path>` | {{t:cli.commands.serve.optionTlsKey}} | {{t:cliReference.optionLabels.no}} | - |
| `--mode <mode>` | {{t:cli.commands.serve.optionMode}} | {{t:cliReference.optionLabels.no}} | `daemon` |
| `--machine-key-init` | {{t:cli.commands.serve.optionMachineKeyInit}} | {{t:cliReference.optionLabels.no}} | - |
| `--machine-key <key-id>` | {{t:cli.commands.serve.optionMachineKey}} | {{t:cliReference.optionLabels.no}} | - |


---

<a id="cli-local-group-completion"></a>
## 32. {{t:cliReference.sectionTitles.completion}}

{{t:cli.commands.completion.description}}

<a id="cli-local-completion"></a>
```bash
rdc completion <shell>
```

---

<a id="cli-local-group-telemetry"></a>
## 33. {{t:cliReference.sectionTitles.telemetry}}

{{t:cli.commands.telemetry.description}}

<a id="cli-local-telemetry-off"></a>
### 33.1 off

{{t:cli.commands.telemetry.off.description}}

```bash
rdc telemetry off
```

<a id="cli-local-telemetry-on"></a>
### 33.2 on

{{t:cli.commands.telemetry.on.description}}

```bash
rdc telemetry on
```

<a id="cli-local-telemetry-status"></a>
### 33.3 status

{{t:cli.commands.telemetry.status.description}}

```bash
rdc telemetry status [options]
```

| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |
|------|-------------|----------|---------|
| `--json` | {{t:cli.options.json}} | {{t:cliReference.optionLabels.no}} | - |


---

## {{t:cliReference.errors.heading}}

{{t:cliReference.errors.intro}}

| {{t:cliReference.tableHeaders.error}} | {{t:cliReference.tableHeaders.meaning}} |
|-------|---------|
| {{t:cli.errors.authRequired}} | {{t:cliReference.errors.meanings.authRequired}} |
| {{t:cli.errors.noActiveConfig}} | {{t:cliReference.errors.meanings.noActiveConfig}} |
| {{t:cli.errors.permissionDenied}} | {{t:cliReference.errors.meanings.permissionDenied}} |
| {{t:cli.errors.machineRequired}} | {{t:cliReference.errors.meanings.machineRequired}} |
| {{t:cli.errors.regionRequired}} | {{t:cliReference.errors.meanings.regionRequired}} |

---

## {{t:cliReference.outputFormats.heading}}

{{t:cliReference.outputFormats.text}}

```bash
rdc machine list --output json
rdc machine list --output yaml
rdc machine list --output csv
rdc machine list --output table   # default
```

{{t:cliReference.outputFormats.closing}}
