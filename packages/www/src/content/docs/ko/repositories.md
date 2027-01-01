---
title: "리포지터리"
description: "원격 머신에서 암호화된 리포지터리를 만들고, 마운트하고, 나열하고, 포크하고, 삭제합니다."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: ko
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 리포지터리

리포지터리는 원격 머신에 있는 암호화되고 격리된 단위로, 자체 키를 가지며 이 키는 고객의 구성에 보관됩니다. 마운트하면 애플리케이션 데이터를 위한 격리된 파일 시스템, 호스트와 분리된 전용 Docker 데몬, 서비스마다 자체 주소를 갖는 비공개 네트워크 범위를 제공합니다.

## 리포지터리 만들기

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine`과 `--size`(예: `5G`, `50G`)는 필수입니다. 명령은 다음을 포함한 리포지터리의 값을 생성합니다.

- **리포지터리 GUID**: 머신에서 리포지터리를 식별합니다.
- **디스크 키**: 리포지터리의 디스크와 백업을 여는 암호입니다. 고객의 구성에 있는 `credential` 필드에 보관되며 머신에는 저장되지 않습니다.

> **디스크 키를 안전하게 보관하세요.** 디스크 키를 잃으면 데이터를 복구할 수 없습니다.

## 마운트와 언마운트

마운트는 배포의 일부입니다. `rdc repo up`이 리포지터리를 복호화하고 마운트한 뒤 Rediaccfile을 실행합니다. 별도의 마운트 명령은 없습니다.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint`는 이 버전에서 허용되지 않습니다. 앱은 디스크에서 시작됩니다. 시작과 중지는 [서비스](/ko/docs/services)를 참고하세요.

## 상태 확인과 나열

```bash
rdc repo status my-app
rdc repo list -m server-1
```

목록에는 `Type` 열이 표시됩니다.

| 유형 | 의미 |
|---|---|
| `grand` | 최상위 리포지터리 |
| `fork` | 다른 리포지터리의 포크 |
| `unknown` | CLI가 리포지터리를 분류할 수 없음. 대개 중단된 작업의 잔여물 |

알 수 없는 항목은 [`rdc machine prune --prune-unknown`](/ko/docs/pruning#delete-unknown-images-with---prune-unknown)으로 정리하세요.

## 포크

포크는 자체 GUID와 자체 네트워크 범위를 가진 새롭고 독립적인 리포지터리입니다. 바뀌지 않은 데이터는 부모와 공유하므로 크기와 관계없이 몇 초 만에 준비되며, 변경이 생길 때만 추가 디스크를 사용합니다.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- 포크는 파일에 저장된 자격 증명을 포함해 부모의 디스크 키와 데이터를 그대로 가지고 시작합니다. [Rediacc가 격리하지 않는 것](/ko/docs/ai-agents-safety#what-rediacc-does-not-isolate)을 참고하세요.
- 시크릿, GPU 권한 부여, 권한 부여는 복사되지 않습니다. 포크는 이것들 없이 시작합니다. [시크릿](/ko/docs/repositories-secrets)을 참고하세요.
- `--no-wait`는 컨테이너가 시작되면 반환됩니다. 진행 상황은 `rdc machine status <machine> --containers`로 따라가세요.

Git 커밋처럼 포크를 고정하고, 이름 붙이고, 병합하려면 [Git 방식 브랜칭](/ko/docs/repo-branching)을 참고하세요.

## 소유권 바로잡기

워크스테이션에서 업로드한 파일은 로컬 사용자의 소유권을 그대로 유지합니다. 이를 범용 `rediacc` 사용자에게 넘기세요.

```bash
rdc repo admin ownership my-app
```

`--uid <uid>`는 다른 소유자를 지정합니다. `--root-owned`는 root 소유 파일을 그 소유자에게 넘기며, `--dry-run`으로 미리 보고 `--undo`로 되돌립니다. 언제 쓰는지는 [마이그레이션 가이드](/ko/docs/migration)에 있습니다.

## 검증과 템플릿 적용

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate`는 파일 시스템 무결성을 검사합니다. `template list`는 사용할 수 있는 템플릿을 보여 줍니다.

## 삭제

```bash
rdc repo delete my-app
```

앱은 중지되며, 머신은 디스크를 최소 7일 동안 보관합니다. 그때까지는 데이터, 시크릿, 클라우드 백업과 함께 되살릴 수 있습니다.

```bash
rdc repo deleted list
rdc repo undelete my-app
```

포크는 바로 삭제되며, 그 데이터는 되살릴 수 없습니다. 사람은 터미널에서 `--now`로 앱도 바로 삭제할 수 있습니다. AI 에이전트는 할 수 없습니다.

미리 보려면 `--dry-run`을 추가하세요. `--now`를 줄 때, 클라우드 백업이 만료되도록 두지 않고 [삭제 지연](/ko/docs/backup-restore-retention#delayed-destruction)(기본값 7일) 후에 삭제하려면 `--purge-backups`를 추가하세요.

## 관련 문서

- [스토리지와 크기 조정](/ko/docs/repositories-storage): 크기 조정, trim, 자동 확장
- [리소스 한도](/ko/docs/repositories-limits): 메모리, CPU, I/O, RAM 볼륨
- [시크릿](/ko/docs/repositories-secrets): 배포 시점의 자격 증명
- [리포지터리 이동](/ko/docs/repositories-migrate): 이동 과정과 정리
- [서비스](/ko/docs/services)
