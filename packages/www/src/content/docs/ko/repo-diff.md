---
title: "rdc repo diff"
description: "마운트하거나 두 트리를 직접 훑지 않고, 쓰기 시 복사 포크된 두 리포지토리 사이의 Git 스타일 파일 단위 diff를 봅니다."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: ko
sourceHash: "e9e14218b4e35ca9"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# rdc repo diff

`rdc repo diff`는 서로 관련된 두 리포지토리 사이에서 바뀐 파일을 나열합니다. 포크와 그 부모, 또는 쓰기 시 복사 조상을 공유하는 임의의 두 리포지토리입니다. 이 명령은 읽기 전용이며 머신에서 실행되고, 비용은 리포지토리 크기가 아니라 바뀐 블록 수를 따르므로, 같은 편집이 있는 1GB 리포지토리와 100GB 리포지토리는 같은 시간이 걸립니다.

## 사용하는 때

- 프로덕션의 포크에서 AI 에이전트가 건드린 파일을 변경을 병합하기 전에 확인합니다.
- 복원 뒤에 기대한 파일 집합이 돌아왔고 다른 것은 어긋나지 않았는지 확인합니다.
- 오래 유지된 포크에 누적된 차이를 살펴봅니다.

양쪽이 쓰기 시 복사 조상을 공유해야 하므로 서로 무관한 리포지토리는 비교할 수 없습니다.

## diff 실행

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

위치 인수 ref는 대상(새 쪽)입니다. `--base`는 이전 쪽이며 기본값은 로컬 구성에 기록된 부모입니다.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A`는 추가, `M`은 수정, `D`는 삭제, `R`은 이름 변경입니다.

## 옵션

| 옵션 | 설명 |
|---|---|
| `--base <ref>` | 비교 기준이 되는 리포지토리 |
| `--name-only` | 한 줄에 경로 하나, 상태 문자 없음 |
| `--stat` | 파일별 바이트와 블록 변경량, 합계 포함 |
| `--content [path]` | 텍스트 파일 하나의 unified diff. 바이너리 파일은 `Binary files differ`로 보고 |
| `--fast` | 내용 확인을 건너뜁니다. 더 빠르지만 파일이 수정된 것으로 과다 보고될 수 있음 |
| `-o json` | 스크립트와 에이전트를 위한 구조화된 출력 |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON 출력

결과는 표준 엔벨로프([JSON 출력 레퍼런스](/en/docs/ai-agents-json-output))의 `data`에 들어 있습니다. `added`, `modified`, `deleted`, `renamed` 개수, `total_bytes_changed`, `entries` 배열입니다. 진행 상황은 stderr로 가므로 stdout은 `jq`에 쓰기 깔끔하게 유지됩니다.

| 항목 필드 | 설명 |
|---|---|
| `status` | `A`, `M`, `D`, `R` |
| `path`, `old_path` | 대상 쪽의 경로. `old_path`는 이름 변경에서 나타남 |
| `type` | `file`, `dir`, `symlink`, `other` |
| `old_size`, `size` | 양쪽의 바이트 크기 |
| `bytes_changed`, `blocks_changed` | 블록 단위로 올림한 변경 데이터 양 |
| `content_changed` | 메타데이터만이 아니라 내용이 바뀌었는지 여부 |
| `mode_changed`, `uid_changed`, `gid_changed` | 메타데이터 변경. 참이면 이전 값과 새 값이 함께 표시됨 |
| `old_target`, `new_target` | 바뀐 심볼릭 링크의 대상 |

## 제한 사항

- 이름 변경은 같은 파일이 식별 정보를 유지할 때만 탐지됩니다. 삭제 후 다시 만들면 삭제와 추가로 표시됩니다.
- `--content`는 텍스트 파일만 처리합니다.
- 단편화가 심한 파일 시스템은 바뀐 바이트가 적어도 실행 시간이 길어집니다.

## 관련 문서

- [Git 방식 브랜칭](/en/docs/repo-branching)
- [리포지토리](/en/docs/repositories)
- [암호화된 디스크 이미지를 위한 Git diff](/en/blog/git-diff-for-encrypted-disk-images)
