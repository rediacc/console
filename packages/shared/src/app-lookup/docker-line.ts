/**
 * The image in a `docker pull` or `docker run` line. The options are known by name, since a word behind one is a value or
 * the image depending on it; behind an option that is not known nothing is taken.
 */

const WITH_VALUE = new Set(
  `-a --add-host --annotation --attach --blkio-weight --blkio-weight-device --cap-add --cap-drop --cgroup-parent --cgroupns
  --cidfile --cpu-period --cpu-quota --cpu-rt-period --cpu-rt-runtime -c --cpu-shares --cpus --cpuset-cpus --cpuset-mems
  --detach-keys --device --device-cgroup-rule --device-read-bps --device-read-iops --device-write-bps --device-write-iops
  --dns --dns-opt --dns-option --dns-search --domainname --entrypoint -e --env --env-file --expose --gpus --group-add
  --health-cmd --health-interval --health-retries --health-start-interval --health-start-period --health-timeout -h
  --hostname --ip --ip6 --ipc --isolation --kernel-memory -l --label --label-file --link --link-local-ip --log-driver
  --log-opt --mac-address -m --memory --memory-reservation --memory-swap --memory-swappiness --mount --name --net
  --net-alias --network --network-alias --oom-score-adj --pid --pids-limit --platform -p --publish --pull --restart
  --runtime --security-opt --shm-size --stop-signal --stop-timeout --storage-opt --sysctl --tmpfs --ulimit -u --user
  --userns --uts -v --volume --volume-driver --volumes-from -w --workdir`.split(/\s+/)
);
const ALONE = new Set(
  `-d --detach --disable-content-trust --help --init -i --interactive --no-healthcheck --oom-kill-disable --privileged -P
  --publish-all -q --quiet --read-only --rm --sig-proxy -t --tty -it -ti -dit -itd -dti -di -dt -id -td --use-api-socket`.split(
    /\s+/
  )
);
/** `docker pull -a` takes all tags and no value. */
const PULL_ALONE = new Set(['-a', '--all-tags', '-q', '--quiet', '--disable-content-trust']);
const JOINED = /^-[acehlmpuvw]\S+$/;
const MAX_WORDS = 200;

/** How many words the option at the front takes; undefined for one that is not known. */
function widthOf(word: string, isPull: boolean): 1 | 2 | undefined {
  const [name] = word.split('=', 1);
  const isAlone = isPull ? PULL_ALONE.has(name) : ALONE.has(name);
  if (isAlone) return 1;
  if (WITH_VALUE.has(name) && !(isPull && name !== '--platform')) return word === name ? 2 : 1;
  return !isPull && JOINED.test(word) && !word.startsWith('--') && !ALONE.has(word) ? 1 : undefined;
}

const hasOpenQuote = (word: string): boolean =>
  word.split('"').length % 2 === 0 || word.split("'").length % 2 === 0;

/** The first word that is no option, as it stands there. */
export function imageOfLine(line: string, command: 'pull' | 'run'): string | undefined {
  const words = line.trim().split(/\s+/, MAX_WORDS);
  let at = 0;
  while (words[at]?.startsWith('-')) {
    const width = widthOf(words[at], command === 'pull');
    // A quote that stays open goes over more words, and where it ends is not guessed.
    if (width === undefined || words.slice(at, at + width).some(hasOpenQuote)) return undefined;
    at += width;
  }
  return words[at];
}
