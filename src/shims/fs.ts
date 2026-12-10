/**
 * A tiny in-memory stand-in for `node:fs`, so netguard and cfx-lint run unchanged in the browser.
 * It only implements the synchronous calls those two tools use. Paths are POSIX; the scan root is `/server`.
 * Files dropped by the user are added with `addFile`; only the text files the tools read get content.
 */

interface FileNode {
  kind: 'file';
  content: string | null;
  size: number;
}
interface DirNode {
  kind: 'dir';
  children: Map<string, FsNode>;
}
type FsNode = FileNode | DirNode;

let root: DirNode = { kind: 'dir', children: new Map() };

function parts(p: string): string[] {
  return String(p).replace(/\\/g, '/').split('/').filter((s) => s && s !== '.');
}

function normalize(p: string): string[] {
  const out: string[] = [];
  for (const s of parts(p)) {
    if (s === '..') out.pop();
    else out.push(s);
  }
  return out;
}

function lookup(p: string): FsNode | undefined {
  let node: FsNode = root;
  for (const s of normalize(p)) {
    if (node.kind !== 'dir') return undefined;
    const next = node.children.get(s);
    if (!next) return undefined;
    node = next;
  }
  return node;
}

function enoent(syscall: string, p: string): Error {
  const err = new Error(`ENOENT: no such file or directory, ${syscall} '${p}'`) as Error & { code: string };
  err.code = 'ENOENT';
  return err;
}

/** Remove every file (call before each scan). */
export function resetFs(): void {
  root = { kind: 'dir', children: new Map() };
}

/** Add a file; `content` is null for files that are only listed (images, streams...). */
export function addFile(path: string, content: string | null, size = content?.length ?? 0): void {
  const segs = normalize(path);
  const name = segs.pop();
  if (!name) return;
  let dir = root;
  for (const s of segs) {
    let next = dir.children.get(s);
    if (!next || next.kind !== 'dir') {
      next = { kind: 'dir', children: new Map() };
      dir.children.set(s, next);
    }
    dir = next;
  }
  dir.children.set(name, { kind: 'file', content, size });
}

class Stats {
  constructor(private node: FsNode) {}
  get size(): number {
    return this.node.kind === 'file' ? this.node.size : 0;
  }
  isFile(): boolean {
    return this.node.kind === 'file';
  }
  isDirectory(): boolean {
    return this.node.kind === 'dir';
  }
  isSymbolicLink(): boolean {
    return false;
  }
}

class Dirent extends Stats {
  constructor(
    public name: string,
    node: FsNode,
  ) {
    super(node);
  }
}

export function existsSync(p: string): boolean {
  return lookup(p) !== undefined;
}

export function statSync(p: string): Stats {
  const node = lookup(p);
  if (!node) throw enoent('stat', p);
  return new Stats(node);
}

export const lstatSync = statSync;

export function realpathSync(p: string): string {
  if (!lookup(p)) throw enoent('realpath', p);
  return '/' + normalize(p).join('/');
}

export function readdirSync(p: string, opts?: { withFileTypes?: boolean }): any[] {
  const node = lookup(p);
  if (!node) throw enoent('scandir', p);
  if (node.kind !== 'dir') throw Object.assign(new Error(`ENOTDIR: not a directory, scandir '${p}'`), { code: 'ENOTDIR' });
  const names = [...node.children.keys()].sort();
  return opts?.withFileTypes ? names.map((n) => new Dirent(n, node.children.get(n)!)) : names;
}

export function readFileSync(p: string, _enc?: unknown): string {
  const node = lookup(p);
  if (!node || node.kind !== 'file' || node.content === null) throw enoent('open', p);
  return node.content;
}

const fs = { existsSync, statSync, lstatSync, realpathSync, readdirSync, readFileSync, resetFs, addFile };
export default fs;
