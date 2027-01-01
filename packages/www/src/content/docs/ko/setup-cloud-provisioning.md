---
title: "클라우드 프로비저닝"
description: "rdc CLI로 클라우드 공급자에서 서버를 만들고 삭제합니다. 설정과 프록시 구성도 포함됩니다."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: ko
sourceHash: "c11ae943b94e8040"
sourceCommit: "8f6b79c367106d4c05b4d70105b14fb132b0e08a"
---

# 클라우드 프로비저닝

서버를 직접 만드는 대신 클라우드 공급자를 한 번 등록해 두면, `rdc machine provision`이 가상 머신을 만들고, 등록하고, 설정까지 해 줍니다. 프로비저닝은 [OpenTofu](https://opentofu.org/)로 실행되므로 워크스테이션에 설치되어 있어야 합니다.

## 준비

1. [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/)에서 OpenTofu를 설치합니다.
2. 새 서버가 신뢰하도록 SSH 키를 구성에 등록합니다.

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. 공급자 API 토큰을 환경 변수로 내보냅니다. 토큰은 명령줄로 전달되지 않습니다.

## 공급자 추가

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| 옵션 | 설명 |
|--------|-------------|
| `--provider <source>` | `linode/linode`나 `hetznercloud/hcloud` 같은 알려진 공급자. 일부만 테스트했습니다. AWS, Azure, Google Cloud의 설정은 아직 테스트하지 않았습니다 |
| `--source <source>` | 사용자 정의 공급자의 OpenTofu 소스. `--resource`, `--ipv4-output`, `--ssh-key-attr`로 매핑 |
| `--token-env <var>` | API 토큰을 담은 환경 변수 |
| `--region <region>`, `--type <type>`, `--image <image>` | 새 머신의 기본값 |
| `--ssh-user <user>` | SSH 사용자, 기본값 `root` |

`--provider`와 `--source` 중 하나는 필수입니다. `rdc provider list`는 등록된 공급자를 보여 주고 `rdc provider remove <name>`은 하나를 삭제합니다.

## 머신 프로비저닝

```bash
rdc machine provision prod-2 --provider my-linode
```

이 명령은 다음을 수행합니다.

1. 가상 머신을 만듭니다.
2. SSH가 열릴 때까지 기다립니다.
3. 구성에 머신을 등록합니다.
4. Rediacc 에이전트와 그 의존성을 설치합니다.
5. 프록시와 DNS를 구성합니다. `--base-domain`을 주지 않으면 같은 계열 머신에서 기본 도메인을 가져옵니다.

`--region`, `--type`, `--image`는 머신 하나에 한해 공급자 기본값을 덮어씁니다. `--no-infra`는 프록시와 DNS 단계를 건너뛰고, `--debug`는 자세한 출력을 보여 줍니다.

## 머신 프로비저닝 해제

```bash
rdc machine deprovision prod-2
```

이 명령은 가상 머신을 삭제하고 구성에서 제거합니다. `--force`를 주지 않으면 확인을 요청하며, `machine provision`으로 만든 머신에서만 동작합니다. `--archive-repos`는 머신에 있던 리포지터리의 구성 항목을 자격 증명과 함께 보관하며, 나중에 복원할 수 있습니다.

이 명령은 먼저 머신의 리포지터리를 나열합니다. 그중 현재 구성에 이름이 없는 것이 하나라도 있거나 목록을 읽을 수 없으면, `--force`를 주더라도 거부됩니다. 다른 구성의 리포지터리가 사라지게 되기 때문입니다. 사라졌거나 더 이상 응답하지 않는 머신은 `rdc machine remove prod-2`로 구성에서 제거하며, 이 명령은 아무것도 삭제하지 않습니다. 서버가 아직 남아 있으면 그 뒤에 공급자에서 삭제하세요.

## 관련 문서

- 직접 만든 서버는 [머신 설정](/ko/docs/setup)
- 프록시와 DNS 단계는 [공개 트래픽 설정](/ko/docs/setup-infrastructure)
- 프로비저닝을 해제하기 전에 리포지터리를 보호하려면 [백업 및 복원](/ko/docs/backup-restore)
