import { promises as fs } from 'node:fs';
import {
  createEmptyRdcConfig,
  type RdcConfig,
  stringifyConfig,
} from '@rediacc/shared/config-schema';
import { parseJsonText } from '../utils/json-text.js';

/** Delete `path`, tolerating its absence. */
export async function removeIfPresent(path: string): Promise<void> {
  try {
    await fs.unlink(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

/** Write a `.bak` copy readable by the owner only. */
export async function writeBackup(backupPath: string, content: string): Promise<void> {
  await fs.writeFile(backupPath, content, { mode: 0o600 });
  await fs.chmod(backupPath, 0o600);
}

/**
 * Copy the config file at `configPath` to `backupPath` and return the text it held; null when
 * there is no file yet (first-ever write).
 */
export async function createBackup(configPath: string, backupPath: string): Promise<string | null> {
  let previous: string;
  try {
    previous = await fs.readFile(configPath, 'utf-8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw error;
  }
  await writeBackup(backupPath, previous);
  return previous;
}

export async function ensureDirectory(configDir: string): Promise<void> {
  try {
    await fs.mkdir(configDir, { recursive: true, mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      throw error;
    }
  }
}

/** Create an empty config file at `configPath` when none exists. */
export async function ensureConfigFile(configDir: string, configPath: string): Promise<void> {
  await ensureDirectory(configDir);
  try {
    await fs.access(configPath);
  } catch {
    const emptyConfig = createEmptyRdcConfig();
    try {
      // 'wx': never truncate a file a concurrent caller created (and may already have written to) since the access check.
      await fs.writeFile(configPath, stringifyConfig(emptyConfig), { mode: 0o600, flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

/** Metadata about a backup file; null when no readable backup exists. */
export async function readBackupInfo(
  backupPath: string
): Promise<{ path: string; version: number; id: string; modifiedAt: Date } | null> {
  try {
    const stat = await fs.stat(backupPath);
    const content = await fs.readFile(backupPath, 'utf-8');
    const config = parseJsonText(content) as RdcConfig;
    return {
      path: backupPath,
      version: config.version,
      id: config.id,
      modifiedAt: stat.mtime,
    };
  } catch {
    return null;
  }
}
