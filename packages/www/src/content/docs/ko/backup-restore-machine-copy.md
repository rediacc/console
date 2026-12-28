---
title: "머신 간 복사"
description: "리포지터리를 다른 머신으로 푸시하고, 다시 풀하고, 푸시가 남긴 것을 나열하고, 머신 사이에서 리포지터리를 마이그레이션합니다."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: ko
sourceHash: "6b4e354e9c6350ca"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 머신 간 복사

`rdc repo push`와 `rdc repo pull`은 구성에 이미 있는 두 머신 사이에서 암호화된 리포지터리를 SSH로 복사합니다. 복사 자체에는 계정 서버와 클라우드 스토리지가 관여하지 않습니다. 두 명령 모두 유효한 리포지터리 라이선스가 필요하며, 무료 라이선스로 충분합니다([각 작업에 필요한 것](/ko/docs/subscription-licensing-operations)). 특정 시점의 이력이 필요하면 대신 [스냅샷](/ko/docs/backup-restore-snapshots)을 사용하세요.

각 명령은 ref(`name`, `name:tag`, `name@machine`)로 지정한 리포지터리 하나에 작용합니다. 모든 리포지터리를 한 번에 처리하는 형태는 없습니다.

## 다른 머신에 포크 만들기

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

이 명령은 임시 포크를 만들어 `server-1`로 보내고, 첫 번째 머신에서 임시 포크를 삭제한 뒤 대상 머신에서 복사본을 시작합니다. 구성에는 `my-app-server-1:staging`으로 기록됩니다. `--up`이 없으면 복사본은 시작되지 않습니다.

- 원본은 계속 실행되며 바뀌지 않습니다.
- 저장된 비밀번호를 포함해 앱의 모든 데이터가 함께 옮겨집니다. 리소스 제한은 옮겨지지 않습니다.
- 중단된 경우에는 같은 명령을 다시 실행하세요. 중단된 지점부터 이어집니다.

`server-1`에 도메인이 없으면 복사본에는 공개 주소가 없습니다. 주소를 지정하려면 다음을 실행합니다:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## 푸시

```bash
rdc repo push my-app --to server-1
```

이미지는 같은 GUID로 복사되므로 포크가 아니라 백업 또는 마이그레이션입니다. 독립된 복사본이 필요하면 [다른 머신에 포크를 만드세요](#a-fork-on-another-machine). 첫 푸시는 이미지 전체를 보냅니다. 이후 푸시는 보관된 베이스 이미지를 기준으로 바뀐 블록만, 플래그 없이 보냅니다. 복사본은 실행 중인 리포지터리가 아니라 백업 산출물로 놓입니다. 이를 리포지터리로 바꾸려면 다음을 실행합니다.

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| 옵션 | 효과 |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | 대상. 스토리지 이름은 거부됩니다 |
| `--provision <provider>` | 대상이 없으면 클라우드 공급자로 만듭니다 |
| `--checkpoint` | 이 버전에서는 허용되지 않습니다. 앱은 디스크에서 시작됩니다 |
| `--force` | 기존 백업을 덮어씁니다 |
| `--bwlimit <limit>` | `10M` 같은 전송 상한 |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | 베이스 이미지나 블록 델타 전략을 명시적으로 고릅니다 |

## 풀

```bash
rdc repo pull my-app --from server-1 --up
```

1. 리포지터리가 마운트되어 있으면 언마운트합니다. 풀은 사용 중인 리포지터리를 교체하기를 거부하며, 디렉터리 기반 리포지터리도 마찬가지입니다.
2. 풀을 실행합니다. `--from-machine`, `--force`, `--bwlimit`, `--delta-base`, `--strategy`는 푸시와 같습니다.
3. 같은 명령에서 마운트와 배포까지 하려면 `--up`을 주고, 아니면 나중에 `rdc repo up`을 실행합니다.

## 대상의 복사본이 더 최신일 수 있는 경우

푸시나 풀은 대상의 복사본이 보내는 내용의 이전 상태일 때만 그 복사본을 교체합니다. 일반적인 갱신은 모두 여기에 해당하며, 아무것도 묻지 않습니다.

| 대상의 복사본 | 일어나는 일 |
|-----------------------------|--------------|
| 이전에 여기에서 한 전송이 그곳에 남긴 그대로임 | 교체됩니다 |
| 그 뒤에 그곳에서 사용되었거나, 다른 것이 그 자리에 놓임 | 아무것도 보내기 전에 전송이 거부됩니다. `--force`를 써도 마찬가지입니다 |
| 어느 쪽이 더 오래된 것인지 증명할 것이 없음 | 따로 보관되고 전송은 계속됩니다 |

전송 결과에는 따로 보관된 복사본의 이름이 크기, 마지막 쓰기 시각과 함께 표시됩니다. 이 복사본은 사람이 삭제할 때까지 남습니다. `rdc machine health`가 이를 보고하며, 거부된 전송도 보고합니다. 누군가 결정할 때까지 종료 코드는 1입니다. 복사본을 가진 머신에서 다음을 실행하면 각 복사본과 함께 이를 되돌리거나 삭제하는 명령이 표시됩니다.

```bash
sudo renet repository put-aside --list
```

업데이트 후 첫 전송에서는 이전 전송이 기록을 남기지 않았기 때문에 복사본이 한 번 따로 보관될 수 있습니다. 리포지터리마다 복사본 하나가 보관됩니다. 두 번째 복사본이 불확실한 상태가 되면 전송이 거부됩니다.

스탠바이 복사본을 시작하면 사용한 것으로 간주되어, 다음에 그곳으로 푸시하면 거부됩니다. 스탠바이 복사본을 시험하려면 그곳에서 그 복사본을 포크하고 포크를 시작하세요.

쓰기는 그 시각으로 판단합니다. 디렉터리 기반 리포지터리의 파일에 이전의 정확한 시각을 그대로 되돌려 놓는 쓰기는 rdc가 알아보지 못합니다. `rsync --inplace -t`나 VeraCrypt 컨테이너가 그럴 수 있습니다.

풀은 여유 공간을 먼저 확인하지 않습니다. 풀하는 머신에는 최대 리포지터리 크기만큼의 공간이 필요합니다. 디스크가 가득 차면 풀이 실패하고, 가져온 내용은 삭제되며, 그곳의 복사본은 이전 그대로 남습니다.

이 판단은 전송을 시작하는 rdc가 하므로, 모든 컴퓨터와 푸시하는 모든 작업에 최신 rdc가 필요합니다.

## 푸시가 남긴 것 확인

```bash
rdc repo list --machine server-1
```

복사본은 자기 이름으로 나타납니다. 원시 GUID가 있는 두 번째 행은 다음 푸시를 증분으로 만들어 주는 보관된 베이스입니다. `rdc backup list --machine <machine>`은 예약 실행의 `hot/`과 `cold/` 폴더만 읽으므로 푸시한 복사본은 보여 주지 않습니다.

## 마이그레이션

```bash
rdc repo migrate my-app@server-1 --to server-2
```

마이그레이션은 두 단계로 전송합니다. 리포지터리가 실행되는 동안의 대량 복사와, 델타를 위한 짧은 정지입니다. 리포지터리를 옮기는 것이므로 이후 이전 머신에서는 아무것도 실행되지 않습니다. 그 디스크는 거기에 최소 7일 동안 보관되며, `--keep-source`를 주면 사람이 삭제할 때까지 보관됩니다. [이전 디스크](/ko/docs/repositories-migrate#the-old-disk)를 참고하세요. 푸시는 소스를 건드리지 않습니다.

| 옵션 | 효과 |
|--------|--------|
| `--provision <provider>` | `hetzner`나 `linode` 같은 공급자로 대상을 만듭니다 |
| `--checkpoint` | 이 버전에서는 허용되지 않습니다. 앱은 디스크에서 시작됩니다 |
| `--skip-dns` | DNS 레코드 갱신을 건너뜁니다 |
| `--bwlimit`, `--delta-base`, `--strategy` | 푸시와 같습니다 |

## 관련 문서

- [백업 및 복원](/ko/docs/backup-restore)
- [백업 다운로드](/ko/docs/backup-download)
- [리포지터리](/ko/docs/repositories)
