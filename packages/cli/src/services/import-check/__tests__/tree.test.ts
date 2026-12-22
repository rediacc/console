import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AcceptanceCheck } from '../accept.js';
import { checkTree } from '../source-tree.js';
import { classifyDotnet } from '../tree.js';

const accept: AcceptanceCheck = () => Promise.resolve({ denials: [] });
let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'import-check-tree-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(file: string, text: string): void {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
}

const project = (body: string): string => `<Project Sdk="Microsoft.NET.Sdk">${body}</Project>`;
const run = () => checkTree(root, { source: {}, accept });

describe('classifyDotnet', () => {
  it.each([
    ['<TargetFramework>net8.0</TargetFramework>', 'modern'],
    ['<TargetFramework>net10.0</TargetFramework>', 'modern'],
    ['<TargetFramework>netcoreapp3.1</TargetFramework>', 'modern'],
    ['<TargetFrameworks>net48;net8.0</TargetFrameworks>', 'modern'],
    ['<TargetFramework>net48</TargetFramework>', 'framework'],
    ['<TargetFrameworkVersion>v4.7.2</TargetFrameworkVersion>', 'framework'],
    ['<TargetFramework>net8.0-windows</TargetFramework>', 'windows'],
    ['<TargetFramework>netstandard2.0</TargetFramework>', 'library'],
    ['<TargetFramework>$(Shared)</TargetFramework>', 'unknown'],
    ['<!-- <TargetFramework>net8.0</TargetFramework> -->', 'unknown'],
  ])('%s is %s', (body, expected) => {
    expect(classifyDotnet('a.csproj', project(body)).class).toBe(expected);
  });
});

describe('a source tree', () => {
  it('needs a container for modern .NET, names Windows parts, and refuses .NET Framework', async () => {
    put(
      'Api/Api.csproj',
      project(
        '<TargetFramework>net8.0</TargetFramework><PackageReference Include="Microsoft.Win32.Registry" />'
      )
    );
    put('Old/Old.csproj', project('<TargetFrameworkVersion>v4.8</TargetFrameworkVersion>'));
    const { apps, checklist } = await run();
    expect(apps.map((a) => [a.name, a.verdict, a.reasons.map((r) => r.code)])).toEqual([
      ['Api', 'needs-container', ['dotnet.modern', 'windowsParts']],
      ['Old', 'cannot-move', ['dotnet.framework']],
    ]);
    expect(checklist.length).toBeGreaterThan(0);
  });

  it('plans a compose project from where it is, with no copy step', async () => {
    put('docker-compose.yml', 'services: { web: { image: nginx, volumes: ["./html:/html"] } }');
    const [app] = (await run()).apps;
    expect(app.verdict).toBe('ready');
    expect(app.plan?.steps.map((s) => s.code)).not.toContain('copy');
    expect(app.plan?.steps.find((s) => s.code === 'upload')?.command).toContain(root);
    expect(app.plan?.sizeComplete).toBe(false);
  });

  it('says so when it knows nothing about the directory', async () => {
    put('notes.txt', 'x');
    expect((await run()).apps[0]).toMatchObject({ verdict: 'unknown', plan: null });
  });

  it('asks for a container when there is only a manifest', async () => {
    put('package.json', '{}');
    put('node_modules/x/Dockerfile', 'FROM x');
    expect((await run()).apps[0].verdict).toBe('needs-container');
  });
});
