---
title: "백업 다운로드"
description: "리포지터리의 암호화된 이미지를 로컬 디렉터리나 외장 드라이브에 복사하고, 스냅샷마다 파일 하나를 보관하고, 머신 없이 백업 저장소에서 다시 만듭니다."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: ko
sourceHash: "aa3dcbd956800867"
sourceCommit: "4293e210c76601e48da7afd05d3558e47058af15"
---

# 백업 다운로드

`rdc backup download`는 리포지터리의 암호화된 이미지 사본을 로컬 디렉터리나 외장 드라이브에 보관합니다. 사본은 머신에 있는 것과 같은 암호문이며 이를 여는 자격 증명은 구성에 남으므로, 자격 증명을 안전하게 지키는 방법은 [구성 스토리지](/ko/docs/config-storage) 등록입니다. 자격 증명 없이는 이미지를 열 수 없습니다.

## 머신에서 다운로드

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. 드라이브를 마운트합니다. `--to`는 이미 있고 쓸 수 있는 디렉터리여야 하며 만들어지지 않습니다.
2. 명령을 실행합니다. 매 실행마다 리포지터리를 임시로 스냅샷하고, rsync로 차이를 보내고, sha256을 머신의 스냅샷과 비교합니다.
3. 이미지는 `<machine>/<name>.<tag>.<time>.img`에 있으며 옆에 `.state.json` 파일이 있습니다.

실행마다 별도의 파일을 쓰므로 이전 사본이 남습니다. 전송량과 공간을 아끼려면 `--update`를 붙이세요. 그러면 가장 최근의 이전 사본이 rsync 델타로 새 스냅샷으로 바뀌고, 대상에는 사본 두 개가 아니라 하나의 공간만 있으면 됩니다. 이전 사본은 남지 않으며, 출력에 두 스냅샷이 모두 표시됩니다. `--update <file>`로 다른 사본을 고를 수 있습니다. 여유 공간을 먼저 확인합니다.

유용한 플래그: `--all -m <machine>`은 머신의 모든 그랜드 리포지터리를 복사하고(`--include-forks`는 포크 추가), `--bwlimit <rate>`는 대역폭 상한(`100Mbps`, `12.5M`), `--checkpoint`는 먼저 리포지터리를 동결하고, `--retries <n>`은 네트워크 실패 후 재시도 횟수(기본값 3), `--skip-verify`는 sha256 비교를 건너뛰고, `--skip-space-check`는 여유 공간이 모자랄 수 있을 때 거부하는 대신 경고합니다.

### 중단된 실행

상태 파일은 `status`를 기록하며, 실행이 검증되기 전까지는 `incomplete`(사용 불가)로 남습니다. 중단된 뒤에는 같은 명령을 다시 실행하세요. 차이만 전송되며, 상태가 `complete`가 되면 0으로 종료합니다.

### 요구 사항과 드라이브

전송에는 로컬에 rsync 3.1.3 이상이 필요하며 SFTP 대체 수단은 없습니다. macOS에서는 번들된 openrsync로는 실행할 수 없으므로 `brew install rsync`를 실행하세요. Windows에서는 rsync가 있는 MSYS2를 설치하거나 데스크톱 앱을 사용하세요. FAT32는 4GiB를 넘는 파일을 담을 수 없으며 실행이 거부됩니다. 희소 파일을 지원하지 않는 exFAT는 겉보기 크기 전체를 저장합니다.

## 백업 저장소에서 다운로드

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store`는 머신 없이 청크 저장소에서 이미지를 다시 만듭니다. 저장소 가져오기는 모든 청크를 검증하고 스스로 재개하므로, 리포지터리 이름 정확히 하나만 받고 위의 머신 다운로드 플래그는 받지 않습니다.

- **토큰.** `REDIACC_TOKEN`에는 `backup:read`와 `backup:restore` 범위가 필요합니다. CLI 로그인에는 `backup:restore`가 포함되지 않으므로, 조직 소유자나 관리자로서 포털의 API Tokens 페이지에서 팀 범위로 토큰을 만드세요.
- **스냅샷.** 지정한 리포지터리의 가장 최근 것을 가져옵니다. 포크는 자체 스냅샷을 가지므로 `name:tag`로 지정합니다. `--at <time|snapshot>`은 다른 것을 고르고, `--from <storeId>`는 지정한 [저장소](/ko/docs/backup-destinations)에서 읽습니다.
- **스크립트.** 리포지터리의 백업이 두 머신에서 왔고 `rdc`가 어느 쪽을 뜻하는지 알 수 없으면 스크립트는 거부됩니다. `mail@<machine>` 형식으로 머신을 한 번 지정하면 같은 명령이 매일 밤 동작합니다. 구성에 없는 머신의 경우, 거부 메시지에 이름 대신 사용할 코드가 출력됩니다.
- **재개.** 중단된 가져오기는 부분 사본을 유지하며 같은 명령이 이어서 진행합니다.

이미지는 `<dir>/<name>.<tag>.<snapshot>.img`에 기록됩니다. `<snapshot>`은 스냅샷의 UTC 시각과 짧은 ID이므로 스냅샷마다 자기 파일이 남고, 다운로드가 다른 다운로드를 바꾸는 일은 없습니다. Linux가 아닌 곳에서는 암호화된 상태로 남아 로컬에서 열 수 없으므로 `rdc backup upload`로 Linux 머신에 보내세요.

전송량과 공간을 아끼려면 `--update <file>`로 같은 디렉터리의 이전 이미지를 가져오는 스냅샷으로 바꿉니다. 이전 이미지는 남지 않으며, 출력에 두 스냅샷이 모두 표시됩니다.

## 사본 다시 업로드

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload`는 다운로드한 이미지를 머신으로 보내고 새 리포지터리로 등록합니다. 전송은 중단 뒤에도 재개되며, 머신은 이미지를 놓기 전에 sha256을 확인하고 이미지가 유효한 암호화 리포지터리인지 확인합니다. 자격 증명은 이미지 옆의 상태 파일이 제공하며, 파일을 잃었다면 `--from-repo <name>`이 자격 증명을 가진 리포지터리를 지정합니다. 다른 플래그: `--as <name>`은 리포지터리 이름을 정하고, `--datastore <name>`은 데이터스토어를 고르고, `--up`은 시작하고, `--bwlimit`와 `--retries`는 다운로드와 같으며, `--skip-verify`는 sha256 비교를 건너뜁니다.

업로드한 이미지는 고객 자신의 데이터를 되돌립니다. 리포지터리가 며칠 뒤에 시작되거나 같은 구성을 가진 다른 컴퓨터에서 시작되더라도 첫 라이선스는 머신 수 때문에 기다리지 않습니다. 이미지를 복사한 원본 리포지터리를 계정이 알지 못하면 라이선스는 새 작업으로 계산되며, `rdc`가 전송 전에 이를 알립니다. 이 첫 라이선스 전에 구버전 `rdc`가 구성을 변경하면 원본 정보가 사라지고 라이선스는 새 작업으로 계산됩니다. 그 구성을 사용하는 모든 `rdc`를 먼저 업데이트해야 합니다.

## 오래된 전송 스냅샷

강제로 종료된 전송은 스냅샷을 남길 수 있습니다. `rdc machine prune <machine>`이 이를 제거합니다(`--dry-run`은 먼저 나열).

## 관련 문서

- [백업 및 복원](/ko/docs/backup-restore)
- [머신 간 복사](/ko/docs/backup-restore-machine-copy)
- [정리](/ko/docs/pruning)
