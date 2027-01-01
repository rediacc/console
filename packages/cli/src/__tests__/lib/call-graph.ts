/**
 * A name-resolved call graph of the CLI sources, for the tests that ask what a command can reach.
 *
 * The compiler the repo pins has no JavaScript API, so the sources are parsed with oxc and names are resolved here. The graph is an over-approximation on purpose: a unit reaches everything it names, whether or not the branch that names it runs. A test built on it can ask for a reason too often, and within the limits below never too seldom.
 *
 * A UNIT is a top-level function or const, a class, a class member, one `.action(...)` callback (one register function holds many commands) or one step handler. A unit reaches another by naming it: an identifier, or an import (static, re-exported or `await import()`). A class that is named is LIVE, and a member of a live class is reached once any reached unit reads a property of that name, so an object that was handed on is followed without knowing its type.
 *
 * STEPS. A machine job plans its follow-up work by name (`planStep('x')`, services/jobs/steps.ts), and a registry finds the handler. The name is the edge here: `planStep('x')` reaches the definition of `x` and the handler bound to it. A command that runs the steps of another command's job (`job wait`) is not given them; the command that planned the step has them.
 *
 * Limits: a property read by a computed key, a function a unit reaches without naming it, and code outside packages/cli/src.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseSync, visitorKeys } from 'oxc-parser';

export interface AstNode {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

export interface Unit {
  /** `file#name`, `file#Class.member`, `file#action@line` or `file#step:name`. */
  id: string;
  file: string;
  /** The parts of the source that belong to the unit. */
  nodes: AstNode[];
  /** The class a member belongs to; the class unit itself carries its own name. */
  owner?: string;
  /** The member's name, absent on the class unit. */
  member?: string;
}

/** What one unit names: other units, the property names it reads. */
interface Named {
  units: Unit[];
  words: ReadonlySet<string>;
}

interface Import {
  from: string;
  /** The exported name, or `*` for a namespace import. */
  name: string;
}

export interface Module {
  file: string;
  source: string;
  program: AstNode;
  units: Map<string, Unit>;
  imports: Map<string, Import>;
  exports: Map<string, Import | string>;
  stars: string[];
  /** Start offset of each `.action(` call to the unit of its callback. */
  actions: { start: number; end: number; unit: Unit; call: AstNode }[];
}

export const isNode = (value: unknown): value is AstNode =>
  typeof value === 'object' && value !== null && typeof (value as AstNode).type === 'string';

export function childNodes(node: AstNode): AstNode[] {
  // Type syntax names no value; the three expression wrappers do.
  if (node.type.startsWith('TS')) return isNode(node.expression) ? [node.expression] : [];
  return (visitorKeys[node.type] ?? []).flatMap((key) => {
    const value = node[key];
    if (Array.isArray(value)) return value.filter(isNode);
    return isNode(value) ? [value] : [];
  });
}

const nameOf = (node: unknown): string | undefined => {
  if (!isNode(node)) return undefined;
  if (node.type === 'Identifier') return node.name as string;
  return node.type === 'Literal' && typeof node.value === 'string' ? node.value : undefined;
};

function boundNames(pattern: unknown): string[] {
  if (!isNode(pattern)) return [];
  if (pattern.type === 'Identifier') return [pattern.name as string];
  if (pattern.type === 'Property') return boundNames(pattern.value);
  if (pattern.type === 'AssignmentPattern') return boundNames(pattern.left);
  return childNodes(pattern).flatMap(boundNames);
}

export function isActionCall(node: AstNode): boolean {
  const callee = node.callee as AstNode | undefined;
  return (
    node.type === 'CallExpression' &&
    callee?.type === 'MemberExpression' &&
    callee.computed !== true &&
    nameOf(callee.property) === 'action'
  );
}

export const lineAt = (source: string, offset: number): number =>
  source.slice(0, offset).split('\n').length;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full);
    return /(?<!\.d|\.test)\.ts$/.test(entry.name) ? [full] : [];
  });
}

function addClass(module: Module, node: AstNode, name: string): void {
  const { file, units } = module;
  const own: AstNode[] = isNode(node.superClass) ? [node.superClass] : [];
  for (const member of (node.body as { body: AstNode[] }).body) {
    const key = nameOf(member.key);
    if (member.type === 'MethodDefinition' && key && key !== 'constructor') {
      const id = `${name}.${key}`;
      const nodes = [...(units.get(id)?.nodes ?? []), member.value as AstNode];
      units.set(id, { id: `${file}#${id}`, file, nodes, owner: name, member: key });
    } else {
      own.push(member);
    }
  }
  units.set(name, { id: `${file}#${name}`, file, nodes: own, owner: name });
}

const calls = (node: unknown, name: string): node is AstNode =>
  isNode(node) && node.type === 'CallExpression' && nameOf(node.callee) === name;

function addStep(module: Module, name: string | undefined, nodes: AstNode[]): void {
  if (!name) throw new Error(`${module.file}: a step whose name is not a literal`);
  const id = `step:${name}`;
  module.units.set(id, { id: `${module.file}#${id}`, file: module.file, nodes });
}

const propertyOf = (node: AstNode | undefined, name: string): unknown =>
  ((node?.properties as AstNode[] | undefined) ?? []).find((p) => nameOf(p.key) === name)?.value;

/** The entries of a step table (`const X: StepDefinition[] = [...]`), or undefined for any other const. */
function stepTable(module: Module, { init, start }: AstNode): AstNode[] | undefined {
  if (!isNode(init) || init.type !== 'ArrayExpression') return undefined;
  if (!module.source.slice(start, init.start).includes('StepDefinition[]')) return undefined;
  return (init.elements as AstNode[]).filter((element) => element.type !== 'SpreadElement');
}

/** One entry of a step table. A call (boundStep, privateStep) only names the module that binds the step: its handler is the bindStepHandler unit. */
function addTableStep(module: Module, element: AstNode): void {
  const isBound = element.type === 'CallExpression';
  const def = isBound ? (element.arguments as AstNode[])[0] : element;
  const name = nameOf(def?.type === 'Literal' ? def : propertyOf(def, 'name'));
  addStep(module, name, isBound ? [] : [element]);
}

function addUnit(module: Module, name: string, node: AstNode): void {
  const nodes = [...(module.units.get(name)?.nodes ?? []), node];
  module.units.set(name, { id: `${module.file}#${name}`, file: module.file, nodes });
}

/** Adds the consts of one statement and answers with their names. */
function addConsts(module: Module, node: AstNode): string[] {
  return (node.declarations as AstNode[]).flatMap((declarator) => {
    const steps = stepTable(module, declarator);
    if (steps) {
      for (const step of steps) addTableStep(module, step);
      return [];
    }
    const names = boundNames(declarator.id);
    for (const name of names) addUnit(module, name, declarator);
    return names;
  });
}

/** Adds what a top-level statement declares and answers with the names. */
function addDeclaration(module: Module, node: AstNode): string[] {
  const name = nameOf(node.id) ?? 'default';
  switch (node.type) {
    case 'ClassDeclaration':
      addClass(module, node, name);
      return [name];
    case 'FunctionDeclaration':
      addUnit(module, name, node);
      return [name];
    case 'VariableDeclaration':
      return addConsts(module, node);
    case 'ExpressionStatement':
      if (calls(node.expression, 'bindStepHandler')) {
        const [step, ...handler] = node.expression.arguments as AstNode[];
        addStep(module, nameOf(step), handler);
      }
      return [];
    default:
      return [];
  }
}

function addImport(module: Module, node: AstNode, from: string): void {
  for (const spec of node.specifiers as AstNode[]) {
    const local = nameOf(spec.local);
    if (!local || spec.importKind === 'type') continue;
    let name = '*';
    if (spec.type === 'ImportDefaultSpecifier') name = 'default';
    if (spec.type === 'ImportSpecifier') name = nameOf(spec.imported) ?? local;
    module.imports.set(local, { from, name });
  }
}

function addExports(module: Module, node: AstNode, from: string | undefined): void {
  const declared = isNode(node.declaration) ? addDeclaration(module, node.declaration) : [];
  for (const name of declared) module.exports.set(name, name);
  for (const spec of (node.specifiers as AstNode[] | undefined) ?? []) {
    const local = nameOf(spec.local) ?? '';
    module.exports.set(nameOf(spec.exported) ?? local, from ? { from, name: local } : local);
  }
}

function collectActions(module: Module, node: AstNode): void {
  if (isActionCall(node)) {
    const line = lineAt(module.source, (node.callee as { property: AstNode }).property.start);
    const id = `${module.file}#action@${line}`;
    const unit: Unit = { id, file: module.file, nodes: node.arguments as AstNode[] };
    module.actions.push({ start: node.start, end: node.end, unit, call: node });
    module.units.set(`action@${line}`, unit);
  }
  for (const child of childNodes(node)) collectActions(module, child);
}

/** Adds one top-level statement; `from` is the module of this tree it imports from or re-exports. */
function addStatement(module: Module, node: AstNode, from: string | undefined): void {
  if (node.type === 'ExportNamedDeclaration') return addExports(module, node, from);
  if (node.type !== 'ImportDeclaration' && node.type !== 'ExportAllDeclaration') {
    addDeclaration(module, node);
    return;
  }
  if (!from || node.importKind === 'type') return;
  if (node.type === 'ImportDeclaration') addImport(module, node, from);
  else module.stars.push(from);
}

/** What a walk over one unit collects. */
interface Walk {
  module: Module;
  isAction: boolean;
  units: Set<Unit>;
  words: Set<string>;
  /** The modules the unit imports while it runs. */
  dynamic: string[];
}

/** One question about what a command can reach. */
class Closure {
  readonly seen = new Map<string, string | null>();
  private readonly queue: Unit[] = [];
  private readonly words = new Set<string>();
  /** Members of live classes whose name no reached unit has read yet, with the class that has them. */
  private readonly waiting = new Map<string, { unit: Unit; by: string }[]>();

  constructor(
    private readonly graph: CallGraph,
    private readonly cut: ReadonlySet<string>
  ) {}

  run(from: readonly Unit[]): Map<string, string | null> {
    for (const unit of from) this.enter(unit, null);
    for (let unit = this.queue.pop(); unit; unit = this.queue.pop()) {
      const { units, words } = this.graph.names(unit);
      for (const word of words) this.read(word, unit.id);
      for (const next of units) this.enter(next, unit.id);
    }
    return this.seen;
  }

  private enter(unit: Unit, by: string | null): void {
    if (this.seen.has(unit.id)) return;
    this.seen.set(unit.id, by);
    if (this.cut.has(unit.id)) return;
    this.queue.push(unit);
    if (unit.owner && !unit.member) this.live(unit);
  }

  private live(cls: Unit): void {
    for (const unit of this.graph.members(cls)) {
      if (!unit.member || this.words.has(unit.member)) {
        this.enter(unit, cls.id);
        continue;
      }
      const others = this.waiting.get(unit.member) ?? [];
      this.waiting.set(unit.member, [...others, { unit, by: cls.id }]);
    }
  }

  private read(word: string, by: string): void {
    if (this.words.has(word)) return;
    this.words.add(word);
    for (const { unit } of this.waiting.get(word) ?? []) this.enter(unit, by);
    this.waiting.delete(word);
  }
}

export class CallGraph {
  readonly modules = new Map<string, Module>();
  private readonly edges = new Map<string, Named>();
  private readonly steps = new Map<string, Unit[]>();

  constructor(readonly root: string) {
    for (const full of sourceFiles(root)) {
      const file = relative(root, full).replaceAll('\\', '/');
      this.modules.set(file, this.parse(file, readFileSync(full, 'utf8')));
    }
    for (const module of this.modules.values()) {
      for (const [name, unit] of module.units) {
        if (!name.startsWith('step:')) continue;
        this.steps.set(name.slice(5), [...(this.steps.get(name.slice(5)) ?? []), unit]);
      }
    }
  }

  private target(file: string, specifier: unknown): string | undefined {
    const text = nameOf(specifier);
    if (!text?.startsWith('.')) return undefined;
    const base = relative(this.root, resolve(this.root, dirname(file), text)).replace(/\.js$/, '');
    return `${base.replaceAll('\\', '/')}.ts`;
  }

  private parse(file: string, source: string): Module {
    const parsed = parseSync(file, source, { sourceType: 'module' });
    if (parsed.errors.length > 0) throw new Error(`${file}: ${parsed.errors[0]?.message}`);
    const program = parsed.program as unknown as AstNode;
    const module: Module = {
      file,
      source,
      program,
      units: new Map(),
      imports: new Map(),
      exports: new Map(),
      stars: [],
      actions: [],
    };
    for (const node of program.body as AstNode[]) {
      addStatement(module, node, this.target(file, node.source));
    }
    collectActions(module, program);
    return module;
  }

  /** The unit an exported name of a module is, through re-exports. */
  exported(file: string, name: string, seen = new Set<string>()): Unit | undefined {
    const module = this.modules.get(file);
    if (!module || seen.has(file)) return undefined;
    seen.add(file);
    const entry = module.exports.get(name);
    if (typeof entry === 'string') return this.local(module, entry);
    if (entry) return this.exported(entry.from, entry.name);
    for (const star of module.stars) {
      const found = this.exported(star, name, seen);
      if (found) return found;
    }
    return undefined;
  }

  /** The unit a name means inside a module. */
  local(module: Module, name: string): Unit | undefined {
    const own = module.units.get(name);
    if (own) return own;
    const imported = module.imports.get(name);
    return imported && imported.name !== '*'
      ? this.exported(imported.from, imported.name)
      : undefined;
  }

  private moduleOf(unit: Unit): Module {
    return this.modules.get(unit.file) as Module;
  }

  /** A class unit and its ancestors, nearest first. */
  private lineage(cls: Unit): Unit[] {
    const module = this.moduleOf(cls);
    const base = nameOf(cls.nodes[0]?.type === 'Identifier' ? cls.nodes[0] : undefined);
    const parent = base ? this.local(module, base) : undefined;
    return parent?.owner ? [cls, ...this.lineage(parent)] : [cls];
  }

  /** The members of a live class, inherited ones included. */
  members(cls: Unit): Unit[] {
    return this.lineage(cls).flatMap((of) =>
      [...this.moduleOf(of).units.values()].filter((other) => other.owner === of.owner)
    );
  }

  /** What one unit names. */
  names(unit: Unit): Named {
    const known = this.edges.get(unit.id);
    if (known) return known;
    const walk: Walk = {
      module: this.moduleOf(unit),
      isAction: unit.id.includes('#action@'),
      units: new Set(),
      words: new Set(),
      dynamic: [],
    };
    for (const node of unit.nodes) this.visit(walk, node);
    for (const from of walk.dynamic) {
      for (const other of this.dynamicImport(from, walk.words)) walk.units.add(other);
    }
    const named = { units: [...walk.units], words: walk.words };
    this.edges.set(unit.id, named);
    return named;
  }

  private visit(walk: Walk, node: AstNode): void {
    const next = this.visitNode(walk, node) ?? childNodes(node);
    for (const child of next) this.visit(walk, child);
  }

  /** Notes what one node names, and answers with the nodes to go on with when they are not simply its children. */
  private visitNode(walk: Walk, node: AstNode): AstNode[] | undefined {
    switch (node.type) {
      case 'Identifier':
        this.note(walk, node.name as string, this.local(walk.module, node.name as string));
        return [];
      case 'ImportExpression':
        walk.dynamic.push(this.target(walk.module.file, node.source) ?? '');
        return undefined;
      case 'CallExpression':
        return this.visitCall(walk, node);
      case 'MemberExpression':
        return node.computed === true ? undefined : this.visitMember(walk, node);
      case 'Property':
        return node.computed === true ? undefined : this.visitProperty(walk, node);
      default:
        return undefined;
    }
  }

  private visitCall(walk: Walk, node: AstNode): AstNode[] | undefined {
    // The callback of an action is a unit of its own.
    if (!walk.isAction && isActionCall(node)) return [node.callee as AstNode];
    if (calls(node, 'planStep')) for (const step of this.planned(node)) walk.units.add(step);
    return undefined;
  }

  private visitProperty(walk: Walk, node: AstNode): AstNode[] {
    this.note(walk, nameOf(node.key) ?? '', undefined);
    return [node.value as AstNode];
  }

  private visitMember(walk: Walk, node: AstNode): AstNode[] {
    const member = String((node.property as AstNode).name);
    const space = walk.module.imports.get(nameOf(node.object) ?? '');
    this.note(walk, member, space?.name === '*' ? this.exported(space.from, member) : undefined);
    return [node.object as AstNode];
  }

  private note(walk: Walk, word: string, unit: Unit | undefined): void {
    walk.words.add(word);
    if (unit) walk.units.add(unit);
  }

  /** The units of the step a `planStep(...)` call names; of every step when the name is not a literal. */
  private planned(call: AstNode): Unit[] {
    const name = nameOf((call.arguments as AstNode[])[0]);
    const isLiteral = (call.arguments as AstNode[])[0]?.type === 'Literal';
    if (!isLiteral) return [...this.steps.values()].flat();
    const found = this.steps.get(name as string);
    if (!found?.some((unit) => unit.nodes.length > 0)) {
      throw new Error(`planStep('${name}') names no step whose handler the call graph knows`);
    }
    return found;
  }

  /** What `await import(...)` can hand the unit: each export the unit names, or all of them when it names none. */
  private dynamicImport(from: string, words: ReadonlySet<string>): Unit[] {
    const names = [...(this.modules.get(from)?.exports.keys() ?? [])];
    const used = names.filter((name) => words.has(name));
    return (used.length > 0 ? used : names).flatMap((name) => this.exported(from, name) ?? []);
  }

  /** Every unit reachable from the given ones, each with the unit that led to it. A unit named in `cut` is reported when it is reached, and not entered. */
  closure(from: readonly Unit[], cut: ReadonlySet<string> = new Set()): Map<string, string | null> {
    return new Closure(this, cut).run(from);
  }
}

/** The chain of units that leads to `id`, first to last. */
export function pathTo(seen: ReadonlyMap<string, string | null>, id: string): string[] {
  const out: string[] = [];
  for (let at: string | null | undefined = id; at; at = seen.get(at)) out.unshift(at);
  return out;
}
