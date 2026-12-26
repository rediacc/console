/**
 * The one script `rdc repo import-check` runs on a source, on the stdin of `sh -s`.
 *
 * It is fixed text: no argument, no user input, no path from the caller. It reads and never
 * writes: no temporary file, no container start, nothing installed. The verbs are docker
 * info/ps/inspect/image inspect, systemctl list-units/show, ss, du, cat and sed, and
 * collect-script.test.ts refuses any other docker or systemctl verb.
 *
 * Secret values stay on the source. A container's environment is compared with its image's
 * there, and only the names that differ are sent; each entry is one JSON string, so a value with
 * line breaks cannot pass for a name. A command is compared the same way and only "same" or
 * "changed" is sent, and a unit's command line is cut to its binary. The one text that crosses whole is a compose file, which the
 * acceptance rule needs; the caller holds it in memory and never prints or stores it.
 *
 * Each output line is a record: a type and base64 fields, split by tabs. The last record is
 * `end`, so a cut connection is seen as one.
 */

/** What a report needs of a container; its environment and command are read apart. */
const CONTAINER_TEMPLATE = [
  '{"id":{{json .Id}},"name":{{json .Name}},"state":{{json .State.Status}}',
  '"image":{{json .Config.Image}},"imageId":{{json .Image}},"user":{{json .Config.User}}',
  '"project":{{json (index .Config.Labels "com.docker.compose.project")}}',
  '"service":{{json (index .Config.Labels "com.docker.compose.service")}}',
  '"workingDir":{{json (index .Config.Labels "com.docker.compose.project.working_dir")}}',
  '"configFiles":{{json (index .Config.Labels "com.docker.compose.project.config_files")}}',
  '"stack":{{json (index .Config.Labels "com.docker.stack.namespace")}}',
  '"pod":{{json (index .Config.Labels "io.kubernetes.pod.name")}}',
  '"mounts":{{json .Mounts}},"ports":{{json .HostConfig.PortBindings}}',
  '"networks":[{{range $k, $v := .NetworkSettings.Networks}}{{json $k}},{{end}}null]',
  '"restart":{{json .HostConfig.RestartPolicy.Name}},"privileged":{{json .HostConfig.Privileged}}',
  '"pid":{{json .HostConfig.PidMode}},"ipc":{{json .HostConfig.IpcMode}},"uts":{{json .HostConfig.UTSMode}}',
  '"capAdd":{{json .HostConfig.CapAdd}},"devices":{{json .HostConfig.Devices}}',
  '"securityOpt":{{json .HostConfig.SecurityOpt}},"runtime":{{json .HostConfig.Runtime}}',
  '"networkMode":{{json .HostConfig.NetworkMode}}}',
].join(',');

const IMAGE_TEMPLATE = [
  '{"id":{{json .Id}},"os":{{json .Os}},"architecture":{{json .Architecture}},"size":{{json .Size}}',
  '"digests":{{len .RepoDigests}}}',
].join(',');

/** Seconds one `du` may take before its size is reported as unknown. */
const DU_TIMEOUT_S = 60;

export const COLLECT_SCRIPT = String.raw`
LC_ALL=C; export LC_ALL
PATH="$PATH:/usr/local/bin:/usr/sbin:/sbin"
b() { base64 | tr -d '\n'; }
r() { t=$1; shift; printf '%s' "$t"; for f in "$@"; do printf '\t%s' "$(printf '%s' "$f" | b)"; done; printf '\n'; }
S=""
if [ "$(id -u)" != 0 ] && command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1; then S="sudo -n"; fi
[ "$(id -u)" = 0 ] && ROOT=yes || ROOT=no
[ -n "$S" ] && ROOT=yes
r system "$(uname -s)" "$(uname -m)" "$(sed -n 's/^PRETTY_NAME="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p' /etc/os-release 2>/dev/null)" "$ROOT"

D=""; WHY=missing
if command -v docker >/dev/null 2>&1; then
  WHY=refused
  if docker ps -q >/dev/null 2>&1; then D="docker"
  elif [ -n "$S" ] && $S docker ps -q >/dev/null 2>&1; then D="$S docker"; fi
fi
command -v podman >/dev/null 2>&1 && r other podman
{ command -v k3s || command -v kubelet; } >/dev/null 2>&1 && r other kubernetes

size() {
  [ -e "$1" ] || $S test -e "$1" || return 0
  if [ -d "$1" ] || $S test -d "$1"; then k=directory; else k=file; fi
  r path "$1" "$k"
  n=$(timeout ${DU_TIMEOUT_S} $S nice -n 19 du -skx "$1" 2>/dev/null) && r size "$1" "$(printf '%s' "$n" | sed -n '$s/[^0-9].*//p')"
}

if [ -n "$D" ]; then
  r docker ok "$($D info --format '{{.ServerVersion}}' 2>/dev/null)" "$($D info --format '{{.OSType}}' 2>/dev/null)" "$($D info --format '{{.Swarm.LocalNodeState}}' 2>/dev/null)"
  for id in $($D ps -aq --no-trunc); do
    r container "$($D inspect -f '${CONTAINER_TEMPLATE}' "$id" 2>/dev/null)"
    i=$($D inspect -f '{{.Image}}' "$id" 2>/dev/null)
    a=$($D inspect -f '{{json .Config.Entrypoint}}{{json .Config.Cmd}}' "$id" 2>/dev/null)
    c=$($D image inspect -f '{{json .Config.Entrypoint}}{{json .Config.Cmd}}' "$i" 2>/dev/null)
    r env "$id" "$({ $D image inspect -f '{{range .Config.Env}}{{json .}}{{println}}{{end}}' "$i" 2>/dev/null; echo; echo ---; $D inspect -f '{{range .Config.Env}}{{json .}}{{println}}{{end}}' "$id" 2>/dev/null; } | awk '/^---$/ { own = 1; next } !own { image[$0] = 1; next } /^"/ && !($0 in image) { sub(/^"/, ""); sub(/=.*/, ""); print }')"
    if [ "$a" = "$c" ]; then r command "$id" same; elif [ -n "$c" ]; then r command "$id" changed; fi
  done
  $D ps -aq --no-trunc | while read -r id; do $D inspect -f '{{.Image}}' "$id" 2>/dev/null; done | sort -u | while read -r i; do
    r image "$($D image inspect -f '${IMAGE_TEMPLATE}' "$i" 2>/dev/null)"
    # Docker leaves an empty field out, and a template that names it fails, so this one is read alone.
    r imageuser "$i" "$($D image inspect -f '{{.Config.User}}' "$i" 2>/dev/null)"
  done
  $D ps -a --format '{{.Label "com.docker.compose.project.working_dir"}}|{{.Label "com.docker.compose.project.config_files"}}' | sort -u | while IFS='|' read -r dir files; do
    [ -n "$dir" ] || continue
    size "$dir"
    printf '%s\n' "$files" | tr ',' '\n' | while IFS= read -r f; do
      [ -n "$f" ] || continue
      case "$f" in /*) ;; *) f="$dir/$f" ;; esac
      if [ -r "$f" ]; then printf 'compose\t%s\t%s\n' "$(printf '%s' "$f" | b)" "$(b < "$f")"
      elif $S test -r "$f" 2>/dev/null; then printf 'compose\t%s\t%s\n' "$(printf '%s' "$f" | b)" "$($S cat "$f" | b)"; fi
    done
  done
  for id in $($D ps -aq --no-trunc); do $D inspect -f '{{range .Mounts}}{{println .Source}}{{end}}' "$id" 2>/dev/null; done | sort -u | while IFS= read -r p; do
    case "$p" in ''|/|/proc*|/sys*|/dev*|/run*|/var/run*|/etc/localtime|/etc/timezone) ;; *) size "$p" ;; esac
  done
else
  r docker "$WHY" "" "" ""
fi

if command -v systemctl >/dev/null 2>&1 && systemctl list-units --type=service --state=running --no-legend --plain >/dev/null 2>&1; then
  r systemd yes
  systemctl list-units --type=service --state=running --no-legend --plain 2>/dev/null | sed 's/[[:space:]].*//' | while read -r u; do
    [ -n "$u" ] || continue
    frag=$(systemctl show -p FragmentPath "$u" | sed 's/^[^=]*=//')
    wd=$(systemctl show -p WorkingDirectory "$u" | sed 's/^[^=]*=[!-]*//')
    case "$frag:$wd" in /etc/systemd/system/snap.*|*:/) ;; /etc/systemd/system/*:/*|/usr/local/*:/*|/run/systemd/system/*:/*) size "$wd" ;; esac
    r unit "$u" "$frag" "$wd" "$(systemctl show -p ExecStart "$u" | sed -n '1s/.*path=\([^ ;]*\).*/\1/p')"
  done
else
  r systemd no
fi

if command -v ss >/dev/null 2>&1; then
  $S ss -Hltnp 2>/dev/null | while read -r _ _ _ addr _ who; do
    pid=$(printf '%s' "$who" | sed -n 's/.*pid=\([0-9]*\).*/\1/p')
    name=$(printf '%s' "$who" | sed -n 's/^users:(("\([^"]*\)".*/\1/p')
    group=""; [ -n "$pid" ] && group=$(sed -n '$p' "/proc/$pid/cgroup" 2>/dev/null)
    r listener "$addr" "$name" "$group"
  done
else
  r listeners missing
fi
r end
`;
