---
title: "도구"
description: "SSH로 머신과 리포지터리에 파일을 동기화하고, 터미널을 열고, 포트를 터널링하고, VS Code를 연결합니다."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: ko
sourceHash: "968cd9b127ce6f47"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# 도구

머신과 리포지터리의 일상 작업은 다음 명령들이 맡습니다. `repo sync`는 파일을 옮기고, `term`은 셸을 열고, `repo logs`와 `repo exec`는 컨테이너에 닿고, `vscode`는 편집기를 엽니다. 모두 SSH로 실행됩니다. CLI 자체 업데이트는 [설치](/ko/docs/installation)에 있습니다.

## 파일 동기화

`repo sync`는 SSH 위의 rsync를 사용합니다. 원격 경로는 리포지터리 마운트를 기준으로 합니다.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local`은 업로드에서 여러 경로를 받습니다. `--remote`와 `--remote-file`은 함께 쓸 수 없으며, `--remote-file`은 로컬 파일 정확히 하나만 받습니다.

| 옵션 | 설명 |
|--------|-------------|
| `--dry-run` | 전송하지 않고 변경을 미리 봄 |
| `--mirror` | 대상의 추가 파일을 삭제. 디렉터리 소스만 |
| `--verify` | 전송 후 체크섬 검증 |
| `--exclude <patterns...>` | 일치하는 경로를 건너뜀 |

## 터미널 열기

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

머신 이름은 서버에서 셸을 엽니다. 리포지터리 이름은 `DOCKER_HOST`가 리포지터리 자체 데몬으로 설정된 리포지터리 샌드박스 안에서 셸을 열므로, `docker ps`는 그 컨테이너만 나열합니다. `-c`는 명령 하나를 실행하고 종료합니다.

## 컨테이너에 접근

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

두 명령 모두 `-c`로 컨테이너를 지정합니다. `repo logs`는 `--lines <n>`과 `--timestamps`도 받습니다. `repo exec`는 셸에 필요한 stdin을 열어 두는 `-i`와 `-u <user>`를 받습니다.

머신 전체의 컨테이너 상태는 `rdc machine status server-1 --containers`로 확인합니다.

## 포트 포워딩

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

터널은 컨테이너에 닿는 로컬 포트를 엽니다. `--port`가 없으면 명령은 실행 중인 컨테이너가 하나일 때 그 포트를 감지합니다.

## VS Code 사용

[Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) 확장을 설치한 뒤 다음을 실행합니다.

```bash
rdc vscode connect my-app
```

이 명령은 VS Code를 찾고, SSH 구성을 기록하고, 리포지터리 경로에서 Remote SSH 창을 엽니다. 관련 명령:

`rdc vscode list`는 만들어진 연결을 보여 주고, `rdc vscode cleanup --all`은 연결을 모두 제거하고 `-c <name>`은 하나를 제거하며, `rdc vscode check`는 VS Code와 확장을 확인합니다.

### 브라우저의 VS Code

로컬 VS Code가 없다면 리포지터리 샌드박스 안에서 편집기를 제공하고 아무 브라우저에서나 여세요.

```bash
rdc vscode connect my-app --browser
```

편집기 서버는 머신에 한 번 설치되어 샌드박스 안에서 실행되므로, 파일 트리와 터미널은 리포지터리가 보는 것과 똑같이 봅니다. SSH 터널과 세션별 URL이 브라우저를 엽니다. 서버는 터널이 닫힌 뒤에도 계속 실행되므로 다시 연결하면 재사용합니다. `rdc vscode serve status my-app`과 `rdc vscode serve stop my-app`으로 관리합니다.

| 옵션 | 설명 |
|--------|-------------|
| `--no-open` | 브라우저를 열지 않고 URL을 출력 |
| `--url-only` | 스크립트용으로 URL 한 줄을 출력하고 터널을 유지 |
| `--server-provider <id>` | `openvscode`(기본값) 또는 `code-server` |
| `--server-archive <file>` | 인터넷 없이 머신에 이미 있는 tarball에서 설치 |

## 관련 문서

- [리포지터리](/ko/docs/repositories)
- [CLI와 서버 에이전트](/ko/docs/cli-and-server-agent)
- [치트 시트](/ko/docs/rdc-cheat-sheet)
- [문제 해결](/ko/docs/troubleshooting)
