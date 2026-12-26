/**
 * Read a source tree on this computer with plain file reads, so it works on Windows too. It looks
 * for compose files, Dockerfiles and project manifests, and classifies .NET projects by what their
 * project file declares. It runs nothing and follows no symlink.
 */

import { type Dirent, promises as fs } from 'node:fs';
import path from 'node:path';

const COMPOSE_NAMES = new Set([
  'docker-compose.yml',
  'docker-compose.yaml',
  'compose.yml',
  'compose.yaml',
]);

const MANIFESTS: Record<string, string> = {
  'package.json': 'Node.js',
  'requirements.txt': 'Python',
  'pyproject.toml': 'Python',
  'go.mod': 'Go',
  'pom.xml': 'Java',
  'build.gradle': 'Java',
  'build.gradle.kts': 'Java',
  'composer.json': 'PHP',
  Gemfile: 'Ruby',
  'Cargo.toml': 'Rust',
};

const SKIP = new Set(['node_modules', '.git', 'vendor', 'bin', 'obj', 'dist', 'target', '.venv']);
const MAX_DEPTH = 5;
const MAX_ENTRIES = 50_000;

export type DotnetClass = 'modern' | 'framework' | 'windows' | 'library' | 'unknown';

export interface DotnetProject {
  file: string;
  class: DotnetClass;
  targets: string[];
  /** Windows-only parts the project or its web.config declares, by stable name. */
  windowsParts: string[];
}

export interface TreeFacts {
  root: string;
  composeFiles: string[];
  dockerfiles: string[];
  languages: string[];
  dotnet: DotnetProject[];
  sizeBytes: number;
  /** False when a limit or a refused directory stopped the walk. */
  complete: boolean;
}

/** Declarations that work on Windows only. Each is read from the project file or web.config, never inferred. */
const WINDOWS_PARTS: readonly [string, RegExp][] = [
  ['COM', /<COMReference\b/i],
  ['Windows Forms', /<UseWindowsForms>\s*true/i],
  ['WPF', /<UseWPF>\s*true/i],
  [
    'Windows service',
    /(System\.ServiceProcess|Microsoft\.Extensions\.Hosting\.WindowsServices)\b/i,
  ],
  ['Windows registry', /Microsoft\.Win32\.Registry\b/i],
  ['System.Web (IIS)', /<Reference Include="System\.Web[",]/i],
];

function classify(targets: string[]): DotnetClass {
  if (targets.length === 0) return 'unknown';
  // One target that runs on Linux is enough: a multi-target project can publish that one.
  if (targets.some((tfm) => /^(netcoreapp\d|net([5-9]|\d{2})\.\d)[\d.]*$/.test(tfm)))
    return 'modern';
  if (targets.some((tfm) => /^net\d+\.\d+-windows/.test(tfm))) return 'windows';
  if (targets.some((tfm) => /^(net[1-4]\d{0,2}|v[1-4]\.[\d.]+)$/.test(tfm))) return 'framework';
  if (targets.every((tfm) => tfm.startsWith('netstandard'))) return 'library';
  return 'unknown';
}

/** Classify a .NET project file by its declared target frameworks. */
export function classifyDotnet(file: string, text: string): DotnetProject {
  const body = text.replace(/<!--[\s\S]*?-->/g, '');
  const declared = [...body.matchAll(/<TargetFrameworks?(?:Version)?>([^<]+)</gi)];
  const targets = declared
    .flatMap((m) => m[1].split(';'))
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s !== '');
  return {
    file,
    class: classify(targets),
    targets,
    windowsParts: WINDOWS_PARTS.filter(([, pattern]) => pattern.test(body)).map(([name]) => name),
  };
}

class Walker {
  private seen = 0;
  readonly facts: TreeFacts;

  constructor(root: string) {
    this.facts = {
      root,
      composeFiles: [],
      dockerfiles: [],
      languages: [],
      dotnet: [],
      sizeBytes: 0,
      complete: true,
    };
  }

  async directory(dir: string, depth: number): Promise<void> {
    let entries: Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (depth === 0) throw error;
      this.facts.complete = false;
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      this.seen += 1;
      if (this.seen > MAX_ENTRIES) {
        this.facts.complete = false;
        return;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await this.directory(full, depth + 1);
      else if (entry.isFile()) await this.file(full, dir, depth);
    }
  }

  private async file(full: string, dir: string, depth: number): Promise<void> {
    try {
      this.facts.sizeBytes += (await fs.stat(full)).size;
    } catch {
      this.facts.complete = false;
    }
    const skipped = path
      .relative(this.facts.root, dir)
      .split(path.sep)
      .some((p) => SKIP.has(p));
    // Everything counts for the size; only the readable layers of the tree are searched.
    if (skipped || depth > MAX_DEPTH) return;
    const name = path.basename(full);
    if (COMPOSE_NAMES.has(name)) this.facts.composeFiles.push(full);
    else if (/^(Dockerfile|Containerfile)(\..+)?$/.test(name)) this.facts.dockerfiles.push(full);
    else if (/\.(cs|vb|fs)proj$/i.test(name)) await this.dotnet(full);
    else if (Object.hasOwn(MANIFESTS, name) && !this.facts.languages.includes(MANIFESTS[name])) {
      this.facts.languages.push(MANIFESTS[name]);
    }
  }

  private async dotnet(full: string): Promise<void> {
    try {
      const project = classifyDotnet(
        path.relative(this.facts.root, full),
        await fs.readFile(full, 'utf8')
      );
      this.facts.dotnet.push(project);
    } catch {
      this.facts.complete = false;
    }
  }
}

export async function readTree(root: string): Promise<TreeFacts> {
  const walker = new Walker(path.resolve(root));
  await walker.directory(walker.facts.root, 0);
  return walker.facts;
}
