/**
 * Every account-server path the CLI sources write, with the unit that writes it.
 *
 * A path is an expression whose text contains `/account/api/v1/`: a literal, a template, a `+`, or a const (of this module, an imported one, or a local) that holds one. `cond ? a : b` is two paths. A part that is not a literal is dynamic and shown as `{}`. The method is the `method` literal of an options object beside the path in the same call, GET when the call names none, and `*` when it is not a literal or the path is not an argument of a call.
 *
 * A WRAPPER is a function that puts the prefix before its own parameter (`fetch(`${API}${path}`)`). Its callers in the same module write the paths, so they are the calls, each with the unit that calls the wrapper. A wrapper that is exported, or that nothing in its module calls, is a call by itself.
 */
import {
  type AstNode,
  type CallGraph,
  childNodes,
  isActionCall,
  isNode,
  lineAt,
  type Module,
  type Unit,
} from './call-graph.js';

const API = '/account/api/v1';
/** A dynamic part of a path. */
export const DYN = '\u0000';

export interface AccountCall {
  /** `METHOD inner/path`, dynamic parts as `{}`, without the query. */
  key: string;
  method: string;
  /** The path under `/account/api/v1/`, dynamic parts as DYN, without the query. */
  inner: string;
  /** The query names: literal ones, and for a query built apart the names the unit builds. */
  query: string[];
  unit: string;
  at: string;
}

/** The values a parameter can have when its type is a list of literals (`action: 'remove' | 'extra'`). */
function literalType(param: AstNode): AstNode | undefined {
  const type = (param.typeAnnotation as AstNode | undefined)?.typeAnnotation as AstNode | undefined;
  return type?.type === 'TSUnionType' || type?.type === 'TSLiteralType' ? type : undefined;
}

const list = (value: unknown): AstNode[] => (Array.isArray(value) ? value.filter(isNode) : []);

/** The declarators inside a unit whose name is declared once there, so a use can mean only that one. */
function localConsts(nodes: readonly AstNode[]): Map<string, AstNode | null> {
  const out = new Map<string, AstNode | null>();
  const declare = (name: unknown, init: unknown) => {
    if (typeof name !== 'string') return;
    out.set(name, out.has(name) || !isNode(init) ? null : init);
  };
  const visit = (node: AstNode): void => {
    if (node.type === 'VariableDeclarator') declare((node.id as AstNode).name, node.init);
    for (const param of list(node.params)) {
      const target = param.type === 'AssignmentPattern' ? (param.left as AstNode) : param;
      declare(target.name, literalType(target));
    }
    for (const child of childNodes(node)) visit(child);
  };
  nodes.forEach(visit);
  return out;
}

const WRAPPERS = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'ParenthesizedExpression',
]);

class Evaluator {
  constructor(
    private readonly graph: CallGraph,
    private readonly module: Module,
    private readonly locals: ReadonlyMap<string, AstNode | null>
  ) {}

  /** The texts an expression can have; an expression that is no text has none. */
  texts(node: AstNode, depth = 0): string[] {
    if (depth > 8) return [];
    if (WRAPPERS.has(node.type)) return this.texts(node.expression as AstNode, depth + 1);
    switch (node.type) {
      case 'Literal':
        return typeof node.value === 'string' ? [node.value] : [];
      case 'TemplateLiteral':
        return this.template(node, depth);
      case 'TSLiteralType':
        return this.texts(node.literal as AstNode, depth + 1);
      case 'TSUnionType':
        return this.either(list(node.types), depth);
      case 'ConditionalExpression':
        return [...this.partOf(node.consequent, depth), ...this.partOf(node.alternate, depth)];
      case 'BinaryExpression':
        if (node.operator !== '+') return [];
        return this.join([this.part(node.left, depth), this.part(node.right, depth)]);
      case 'Identifier':
        return this.named(node.name as string, depth);
      default:
        return [];
    }
  }

  private partOf(node: unknown, depth: number): string[] {
    return this.texts(node as AstNode, depth + 1);
  }

  /** The texts of a list of types, or none when one of them is no text. */
  private either(types: AstNode[], depth: number): string[] {
    const texts = types.map((type) => this.partOf(type, depth));
    return texts.every((of) => of.length > 0) ? texts.flat() : [];
  }

  private template(node: AstNode, depth: number): string[] {
    const parts = (node.quasis as { value: { cooked: string } }[]).flatMap((quasi, index) => {
      const expression = (node.expressions as AstNode[])[index];
      return [[quasi.value.cooked], ...(expression ? [this.part(expression, depth)] : [])];
    });
    return this.join(parts);
  }

  private part(node: unknown, depth: number): string[] {
    const texts = this.partOf(node, depth);
    return texts.length > 0 ? texts : [DYN];
  }

  private join(parts: string[][]): string[] {
    return parts.reduce((all, part) => all.flatMap((a) => part.map((b) => a + b)), ['']);
  }

  private named(name: string, depth: number): string[] {
    if (this.locals.has(name)) {
      const init = this.locals.get(name);
      return init ? this.texts(init, depth + 1) : [];
    }
    const unit = this.graph.local(this.module, name);
    const init = unit?.nodes[0]?.init;
    if (!unit || !isNode(init)) return [];
    const home = this.graph.modules.get(unit.file) as Module;
    return new Evaluator(this.graph, home, new Map()).texts(init, depth + 1);
  }
}

function methodOf(callee: AstNode, args: readonly AstNode[]): string {
  const name = String((callee.property as AstNode | undefined)?.name ?? callee.name ?? '');
  // A helper that is no fetch chooses the method itself.
  const unnamed = /fetch/i.test(name) ? 'GET' : '*';
  const options = args.find((arg) => arg.type === 'ObjectExpression');
  if (!options) return args.length > 1 ? '*' : unnamed;
  const properties = options.properties as AstNode[];
  const method = properties.find((p) => p.type !== 'SpreadElement' && nameIs(p.key, 'method'));
  if (!method) return properties.some((p) => p.type === 'SpreadElement') ? '*' : unnamed;
  const value = method.value as AstNode;
  return value.type === 'Literal' ? String(value.value).toUpperCase() : '*';
}

const nameIs = (node: unknown, name: string): boolean => isNode(node) && node.name === name;

/** The query names one node adds: `params.set('a', ..)`, `new URLSearchParams({ a })`, or a text `a=..`. */
function queryNames(node: AstNode): string[] {
  const callee = node.callee as AstNode | undefined;
  const [first] = list(node.arguments);
  switch (node.type) {
    case 'CallExpression': {
      const isSet = nameIs(callee?.property, 'set') || nameIs(callee?.property, 'append');
      return isSet && first?.type === 'Literal' ? [String(first.value)] : [];
    }
    case 'NewExpression': {
      const keys = nameIs(callee, 'URLSearchParams') ? list(first?.properties) : [];
      return keys.flatMap(({ key }) => (isNode(key) ? [String(key.name ?? key.value)] : []));
    }
    case 'TemplateLiteral':
      return textName((node.quasis as { value: { cooked: string } }[])[0]?.value.cooked);
    case 'Literal':
      return textName(node.value);
    default:
      return [];
  }
}

const textName = (text: unknown): string[] => {
  const name = /^&?([A-Za-z]+)=/.exec(String(text))?.[1];
  return name ? [name] : [];
};

/** The query names a unit builds apart from the path. */
const builtQuery = (nodes: readonly AstNode[]): string[] =>
  nodes.flatMap((node) => [...queryNames(node), ...builtQuery(childNodes(node))]);

function callOf(text: string, method: string, unit: string, at: string): AccountCall {
  const rest = text.slice(text.indexOf(API) + API.length).replace(/^\//, '');
  const [inner = '', query = ''] = rest.split(/[?#]/);
  return {
    key: `${method} ${inner.replaceAll(DYN, '{}')}`,
    method,
    inner,
    query: query === '' ? [] : query.split('&').map((pair) => pair.split('=')[0] ?? ''),
    unit,
    at,
  };
}

/** A function that puts a prefix before its parameter: how a call names it, which argument is the path, and the prefix. */
interface Wrapper {
  name: string;
  index: number;
  prefix: string;
  method: string;
}

/** The wrapper a unit is, when the text it writes ends in one of its own parameters. */
function wrapperOf(unit: Unit, node: AstNode, text: string, method: string): Wrapper | undefined {
  const tail = node.type === 'TemplateLiteral' ? (node.expressions as AstNode[]).at(-1) : undefined;
  const root = unit.nodes[0]?.type === 'VariableDeclarator' ? unit.nodes[0].init : unit.nodes[0];
  const params = isNode(root) ? ((root.params as AstNode[] | undefined) ?? []) : [];
  const index = params.findIndex((param) => tail && param.name === tail.name && tail.name);
  const name = unit.member ?? unit.id.split('#')[1];
  // After a slash or in a query the parameter is an id, not a path.
  if (index < 0 || !name || !new RegExp(`[A-Za-z0-9]${DYN}$`).test(text)) return undefined;
  return { name, index, prefix: text.slice(0, -1), method };
}

/** The name a call uses: `name(...)` or `object.name(...)`. */
const calledName = (callee: AstNode): string =>
  String((callee.property as AstNode | undefined)?.name ?? callee.name ?? '');

class Scanner {
  private readonly calls: AccountCall[] = [];
  private readonly wrappers: (Wrapper & { unit: Unit; node: AstNode })[] = [];

  constructor(
    private readonly graph: CallGraph,
    private readonly module: Module
  ) {}

  scan(): AccountCall[] {
    const units = [...new Set(this.module.units.values())];
    for (const unit of units) new UnitScan(this.graph, this.module, unit, this).run();
    for (const wrapper of this.wrappers) this.unwrap(wrapper, units);
    return this.calls;
  }

  /** Notes one text a unit writes: a call, or the prefix of a wrapper. */
  note(text: string, method: string, unit: Unit, node: AstNode): void {
    const wrapper = wrapperOf(unit, node, text, method);
    if (wrapper) this.wrappers.push({ ...wrapper, unit, node });
    else this.add(text, method, unit, node);
  }

  private add(text: string, method: string, unit: Unit, node: AstNode): void {
    const at = `${this.module.file}:${lineAt(this.module.source, node.start)}`;
    const call = callOf(text, method, unit.id, at);
    const named = call.query.filter((name) => !name.includes(DYN));
    const built = named.length < call.query.length ? builtQuery(unit.nodes) : [];
    this.calls.push({ ...call, query: [...new Set([...named, ...built])] });
  }

  private unwrap(wrapper: Scanner['wrappers'][number], units: readonly Unit[]): void {
    const callers = units.flatMap((unit) =>
      callsIn(unit)
        .filter((call) => calledName(call.callee as AstNode) === wrapper.name)
        .map((call) => ({ unit, call }))
    );
    if (callers.length === 0 || this.module.exports.has(wrapper.name)) {
      this.add(`${wrapper.prefix}${DYN}`, wrapper.method, wrapper.unit, wrapper.node);
    }
    for (const { unit, call } of callers) this.unwrapCall(wrapper, unit, call);
  }

  private unwrapCall({ index, prefix, method }: Wrapper, unit: Unit, call: AstNode): void {
    const args = list(call.arguments);
    const evaluator = new Evaluator(this.graph, this.module, localConsts(unit.nodes));
    const texts = args[index] ? evaluator.texts(args[index]) : [];
    const own = method === '*' ? methodOf(call.callee as AstNode, args) : method;
    for (const text of texts.length > 0 ? texts : [DYN]) this.add(prefix + text, own, unit, call);
  }
}

const isActionUnit = (unit: Unit): boolean => unit.id.includes('#action@');

/** Every call expression of a unit; the callback of an action belongs to its own unit. */
function callsIn(unit: Unit): AstNode[] {
  const within = (node: AstNode): AstNode[] => {
    if (!isActionUnit(unit) && isActionCall(node)) return within(node.callee as AstNode);
    const inner = childNodes(node).flatMap(within);
    return node.type === 'CallExpression' ? [node, ...inner] : inner;
  };
  return unit.nodes.flatMap(within);
}

/** Finds the account paths one unit writes. */
class UnitScan {
  private readonly evaluator: Evaluator;

  constructor(
    graph: CallGraph,
    module: Module,
    private readonly unit: Unit,
    private readonly out: Scanner
  ) {
    this.evaluator = new Evaluator(graph, module, localConsts(unit.nodes));
  }

  run(): void {
    for (const node of this.unit.nodes) this.visit(node, '*');
  }

  private visit(node: AstNode, method: string): void {
    const texts = this.pathsOf(node);
    for (const text of texts) this.out.note(text, method, this.unit, node);
    if (texts.length > 0) return;
    if (node.type === 'VariableDeclarator') this.visitConst(node);
    else if (node.type === 'CallExpression') this.visitCall(node);
    else for (const child of childNodes(node)) this.visit(child, '*');
  }

  private pathsOf(node: AstNode): string[] {
    return this.evaluator.texts(node).filter((text) => text.includes(API));
  }

  /** A const that holds a path is read where it is used. */
  private visitConst(node: AstNode): void {
    if (!isNode(node.init)) return;
    const isHolder =
      (node.id as AstNode).type === 'Identifier' && this.pathsOf(node.init).length > 0;
    if (!isHolder) this.visit(node.init, '*');
  }

  private visitCall(node: AstNode): void {
    const callee = node.callee as AstNode;
    this.visit(callee, '*');
    if (!isActionUnit(this.unit) && isActionCall(node)) return;
    const args = list(node.arguments);
    for (const arg of args) this.visit(arg, methodOf(callee, args));
  }
}

/** Every account path the sources write, once per method, path and place. */
export function accountCalls(graph: CallGraph): AccountCall[] {
  return [...graph.modules.values()].flatMap((module) => new Scanner(graph, module).scan());
}
