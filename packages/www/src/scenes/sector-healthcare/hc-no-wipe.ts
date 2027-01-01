/**
 * healthcare, row `noWipe`: ransomware on a department server cannot quietly wipe the backups. A machine holds only a backup
 * session that can add backups, not delete them; a delete from an admin's account waits a server-enforced window, 7
 * days by default, and can be undone inside it (`rdc backup undelete`). A stolen admin account meets the same wait, and a
 * shortening of the window waits out the old one (backup-storage.service.ts setImmutability); owners and admins are
 * mailed when a delete is requested (backup-gc.service.ts BACKUP_INTENT_EVENTS); those two facts are the row's words. Drawn as two delete attempts: the hacked
 * server's is refused before the store, the admin's waits on a scale of seven days while the backups stay.
 * Sources: private/account/src/routes/backups.ts:5-39 (machine session scope; deletes need backup:manage and an
 * owner or admin), private/account/src/services/backup-ledger.ts:20-22 (BACKUP_IMMUTABLE_DEFAULT_DAYS = 7),
 * packages/cli/src/commands/backup-immutability.ts:150 (undelete).
 * Re-angle: backups/create-only (the refused delete alone), backups/immutable-backups (the undo) and
 * personas/ceo-delete-undo (the notice and the week) each draw one half; this picture is the hospital's question,
 * can anyone wipe the backups in one night, with both ways a delete could come. Review r2: the store carries the
 * secret lock (encrypted, as the hero's store), and the copy says the store itself does not lock the files. Review r3:
 * the wait's legend says what it buys, "can be undone for 7 days", not "cannot delete".
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

/** 7 days, 32 units a day, from x 152. */
const DAYS = Array.from({ length: 8 }, (_, i) => 152 + i * 32);

export const scene: Scene = {
  id: 'hc-no-wipe',
  w: 400,
  h: 225,
  nodes: [
    // The hacked department server.
    { id: 'dept', kind: 'machine', x: 16, y: 16, w: 96, h: 64, role: 'danger' },
    // The backups, encrypted (the lock: review r2 fix 7; it stands for encryption, not a storage lock).
    {
      id: 'store',
      kind: 'store',
      x: 248,
      y: 16,
      w: 136,
      h: 104,
      role: 'neutral',
      children: ['kept-a', 'kept-b', 'kept-c', 'store-lock'],
    },
    { id: 'kept-a', kind: 'row', x: 264, y: 36, count: 3, role: 'neutral' },
    { id: 'kept-b', kind: 'row', x: 264, y: 64, count: 3, role: 'neutral' },
    { id: 'kept-c', kind: 'row', x: 264, y: 92, count: 3, role: 'neutral' },
    { id: 'store-lock', kind: 'lock', x: 348, y: 60, size: 24, role: 'secret' },
    // An admin's delete request, and the 7 days it waits, one tick a day.
    { id: 'request', kind: 'window', x: 16, y: 128, w: 96, h: 64, role: 'neutral' },
    { id: 'wait', kind: 'bar', x: 152, y: 148, w: 224, h: 20, role: 'warn' },
    { id: 'days', kind: 'axis', x: 152, y: 176, w: 224, ticks: DAYS, tick: 20, role: 'neutral' },
  ],
  edges: [
    {
      id: 'dept-delete',
      from: 'dept',
      to: 'store',
      means: 'denied',
      points: [
        { x: 112, y: 48 },
        { x: 236, y: 48 },
      ],
    },
    {
      id: 'starts-wait',
      from: 'request',
      to: 'wait',
      means: 'links',
      points: [
        { x: 112, y: 160 },
        { x: 148, y: 160 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'danger', mark: 'stop', text: 'A hacked department server: its delete is refused' },
    { role: 'warn', text: 'Admin deletes can be undone for 7 days' },
    { role: 'secret', mark: 'lock', text: 'The backups stay in the store, encrypted' },
  ],
  timeline: [],
  description:
    "A hacked department server's delete stops short of the locked backup store, refused; an admin's delete request below waits on a scale of seven days, one tick a day, while the encrypted backups stay in the store.",
  figures: [{ text: '7 days', drawn: 'days' }],
};
