---
title: "Rediacc 떠나기"
description: "각 애플리케이션을 데이터, 키, 구성과 함께 가져가 일반 Docker로 실행합니다."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: ko
sourceHash: "631e4f2935303e6f"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Rediacc 떠나기

이 단계는 애플리케이션을 Rediacc가 없는 Linux 서버로 옮깁니다. 그동안 애플리케이션은 원래 머신에서 계속 실행됩니다. 1단계와 2단계는 유료 플랜이 끝나기 전에 하세요. 기본 로컬 스토리지의 Docker 리포지터리에 해당하며, Kubernetes 리포지터리와 Ceph에는 해당하지 않습니다. 직접 소유한 버킷의 스냅샷은 열려 있는 Rediacc 계정으로만 읽을 수 있으므로 먼저 다운로드하세요.

- 새 서버에는 Compose가 포함된 Docker와 `cryptsetup`이 필요합니다. 외장 드라이브로 이미지를 그 서버에 옮기거나 `rsync --sparse`로 복사합니다.
- 드라이브에는 이미지를 담을 공간이 필요하며, 이미지는 리포지터리의 전체 크기까지 커질 수 있습니다. 새 서버에는 꺼낸 파일을 위한 공간도 필요합니다.
- 명령은 태그 `latest`와 구성 `rediacc`를 사용합니다. 다른 태그라면 포인터와 파일 이름의 `latest`를 바꿉니다. 다른 구성이라면 `--config <name>`을 추가합니다. 그 파일은 `<name>.json`입니다.

## 1. 구성과 키 저장

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable`은 최신 구성을 가져와 이 기기에 남깁니다. 구성을 [구성 스토리지](/ko/docs/config-storage)에 둔 적이 없으면 건너뜁니다.
2. `~/.config/rediacc/rediacc.json`을 안전한 곳에 복사합니다. 이 파일에는 SSH 키, 모든 리포지터리의 디스크 키, 저장된 시크릿이 평문으로 들어 있습니다.
3. 나머지 두 명령은 리포지터리 하나의 디스크 키(`credential` 필드)와 시크릿을 보여 줍니다. 둘 다 비밀번호 관리자에 보관하세요. 대화형 터미널이 필요합니다.
4. 마스터 비밀번호가 있으면 파일의 시크릿은 암호화된 상태로 남고, 위의 명령이 비밀번호를 묻습니다. `rdc config master-password remove`를 실행하면 파일이 평문이 됩니다.

## 2. 애플리케이션과 데이터 복사

애플리케이션은 이미지를 복사하는 동안에만 중지됩니다.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

위의 마지막 명령인 `rdc repo up my-app`으로 애플리케이션을 다시 시작합니다. 사본은 드라이브의 `server-1/my-app.latest.<time>.img`이며, 이후의 변경 사항은 들어 있지 않습니다. 최종 이전 때는 처음 두 명령을 한 번 더 실행하고 애플리케이션을 중지된 상태로 둡니다. 실행할 때마다 별도의 파일이 만들어집니다. `--update`를 사용하면 차이만 전송되고 새 사본이 이전 사본을 대체합니다.

이전 상태가 필요하면 호스팅 백업도 다운로드합니다. ID는 `rdc backup manifests -o json`으로 확인하며, 각 ID에 리포지터리와 머신이 함께 표시됩니다.

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

스냅샷마다 별도의 파일 `my-app.latest.<snapshot>.img`이 만들어지므로 한 폴더에 모두 둘 수 있습니다. 토큰과 옵션은 [백업 다운로드](/ko/docs/backup-download)에 있습니다.

## 3. Rediacc 없이 사본 열기

이미지는 표준 암호화 Linux 디스크입니다. `cryptsetup`이 있는 아무 Linux 서버에서나 가장 최근 파일을 열고 1단계의 디스크 키를 입력합니다.

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a`는 데이터베이스에 필요한 파일 소유자를 유지합니다. `--store`로 가져온 이미지는 머신 폴더 없이 `--to`로 지정한 폴더에 바로 있습니다.

## 4. 일반 Docker로 시작

먼저 compose 파일을 바꿉니다.

1. 외부에서 접근해야 하는 서비스마다 `ports:`를 추가합니다. 전에는 Rediacc의 프록시가 이 일을 했습니다.
2. Rediacc가 설정하는 변수인 `SERVICE_IP`, `DB_IP` 같은 `<SERVICE>_IP` 이름과 `REDIACC_*`를 바꿉니다. 연결에는 서비스 이름을, 수신에는 `0.0.0.0`을 사용합니다.
3. `REDIACC_SECRET_<KEY>` 변수와 `secrets:` 아래에서 Rediacc가 제공하는 각 파일 경로를 애플리케이션 자체의 `.env` 또는 시크릿 파일로 바꿉니다.
4. 이름 있는 볼륨을 옮깁니다. 데이터는 `.rediacc/docker/data/volumes/<volume>/_data`에 있습니다.
5. Rediaccfile의 `up()`이 컨테이너를 시작하기 전에 하는 일을 직접 실행합니다.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

시작하기 전에 `docker compose config`의 출력을 읽으세요. 설정되지 않은 변수마다 경고합니다. Compose는 그래도 시작하며, 빠뜨린 시크릿에도 빈 값을 사용합니다.

컨테이너 사이의 서비스 이름은 그대로 작동합니다. 그런 다음 HTTPS용으로 원하는 리버스 프록시를 두고 도메인을 새 서버로 연결합니다.

## 플랜이 끝난 뒤 일어나는 일

| 항목 | 종료 후 |
|---|---|
| 실행 중인 애플리케이션 | 계속 실행되고 다시 시작할 수 있습니다. [각 작업에 필요한 것](/ko/docs/subscription-licensing-operations) 참고 |
| 라이선스 갱신 | 머신 수와 관계없이 계속됩니다 |
| 호스팅 백업 | 새로 만들지 않습니다. 복원과 다운로드는 30일 동안 가능하고, 그 뒤 백업이 삭제됩니다. 안내 이메일이 옵니다 |
| 직접 소유한 버킷의 백업 | 파일은 버킷에 남지만, 열려 있는 Rediacc 계정으로만 읽을 수 있습니다. 2단계처럼 `--from <store-id>`를 붙여 다운로드하세요 |
| 닫은 계정 | 소유자가 30일 동안 복원할 수 있습니다. 그 뒤 구성 스토리지를 포함해 계정과 데이터가 삭제됩니다 |
