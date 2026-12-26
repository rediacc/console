/** What a child process of a test is doing, for the message of a test that ran into its limit (Linux). */
import { readdirSync, readFileSync, readlinkSync } from 'node:fs';

/** What /proc says about a file, or why it says nothing. */
function seen(read: () => string): string {
  try {
    return read().trim();
  } catch (error) {
    return (error as NodeJS.ErrnoException).code ?? 'unreadable';
  }
}

/** Every process below `pid` with its state, where it waits in the kernel and what it has open. */
export function whatRuns(pid: number, depth = 0): string[] {
  const at = `/proc/${pid}`;
  const text = (name: string) => seen(() => readFileSync(`${at}/${name}`, 'utf8'));
  const open = seen(() =>
    readdirSync(`${at}/fd`)
      .map((fd) => `${fd}=${seen(() => readlinkSync(`${at}/fd/${fd}`))}`)
      .join(' ')
  );
  const line =
    `${'  '.repeat(depth)}${pid} ${text('cmdline').replaceAll('\0', ' ').slice(0, 160)} | ` +
    `${/^State:.*$/m.exec(text('status'))?.[0]} | waits in ${text('wchan')} | open: ${open}`;
  const children = text(`task/${pid}/children`).split(' ').map(Number).filter(Boolean);
  return [line, ...children.flatMap((child) => whatRuns(child, depth + 1))];
}
