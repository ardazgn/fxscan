/**
 * Turns what the user dropped or picked (a folder, several files or a .zip) into InputFiles.
 * Only text files the tools read (.lua, .cfg) are loaded; everything else is listed by name and size,
 * so a server with gigabytes of streamed assets is still quick to scan.
 */
import { unzipSync } from 'fflate';
import type { InputFile } from './scan.ts';

const TEXT = /\.(lua|cfg)$/i;
const SKIP = /(^|\/)\.git(\/|$)/;
const MAX_TEXT = 4 * 1024 * 1024;

interface Picked {
  path: string;
  file: File;
}

export type Progress = (msg: string) => void;

/** Files from a drop event: folders are walked recursively. */
export async function fromDataTransfer(dt: DataTransfer, progress: Progress): Promise<InputFile[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
  if (entries.length === 0) return fromFileList(dt.files, progress);
  const picked: Picked[] = [];
  for (const e of entries) await walkEntry(e, '', picked, progress);
  return load(picked, progress);
}

/** Files from <input type=file> (with or without webkitdirectory). */
export async function fromFileList(list: FileList, progress: Progress): Promise<InputFile[]> {
  const picked = [...list].map((file) => ({ path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name, file }));
  return load(picked, progress);
}

async function walkEntry(entry: FileSystemEntry, prefix: string, out: Picked[], progress: Progress): Promise<void> {
  const path = prefix ? `${prefix}/${entry.name}` : entry.name;
  if (SKIP.test(path)) return;
  if (entry.isFile) {
    const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
    out.push({ path, file });
    if (out.length % 500 === 0) progress(`Listing files... ${out.length.toLocaleString()}`);
    return;
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  // readEntries returns at most ~100 entries per call: keep reading until it returns none.
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
    if (batch.length === 0) break;
    for (const child of batch) await walkEntry(child, path, out, progress);
  }
}

async function load(picked: Picked[], progress: Progress): Promise<InputFile[]> {
  // A single .zip: read the archive instead.
  if (picked.length === 1 && /\.zip$/i.test(picked[0].path)) return fromZip(picked[0].file, progress);
  const files: InputFile[] = [];
  let read = 0;
  const wanted = picked.filter((p) => !SKIP.test(p.path));
  const textCount = wanted.filter((p) => TEXT.test(p.path) && p.file.size <= MAX_TEXT).length;
  for (const p of wanted) {
    const isText = TEXT.test(p.path) && p.file.size <= MAX_TEXT;
    const content = isText ? await p.file.text() : null;
    if (isText && ++read % 100 === 0) progress(`Reading Lua and cfg files... ${read.toLocaleString()} of ${textCount.toLocaleString()}`);
    files.push({ path: p.path, content, size: p.file.size });
  }
  return stripCommonFolder(files);
}

export async function fromZip(file: File, progress: Progress): Promise<InputFile[]> {
  progress('Opening the .zip...');
  const data = new Uint8Array(await file.arrayBuffer());
  const listed: InputFile[] = [];
  const texts = unzipSync(data, {
    filter: (f) => {
      if (f.name.endsWith('/') || SKIP.test(f.name)) return false;
      const isText = TEXT.test(f.name) && f.originalSize <= MAX_TEXT;
      if (!isText) listed.push({ path: f.name, content: null, size: f.originalSize });
      return isText;
    },
  });
  const dec = new TextDecoder();
  for (const [name, bytes] of Object.entries(texts)) listed.push({ path: name, content: dec.decode(bytes), size: bytes.length });
  return stripCommonFolder(listed);
}

/** "server-data/resources/x" -> "resources/x" when everything sits in one top folder. */
export function stripCommonFolder(files: InputFile[]): InputFile[] {
  const norm = files.map((f) => ({ ...f, path: f.path.replace(/\\/g, '/').replace(/^\/+/, '') }));
  for (;;) {
    const first = norm[0]?.path.split('/')[0];
    if (!first || !norm.every((f) => f.path.startsWith(first + '/'))) return norm;
    // Keep a lone resource folder's name: it is the resource name cfx-lint reports.
    if (norm.some((f) => /^[^/]+\/(fxmanifest|__resource)\.lua$/i.test(f.path)) && !norm.some((f) => /^[^/]+\/server\.cfg$/i.test(f.path))) {
      return norm;
    }
    for (const f of norm) f.path = f.path.slice(first.length + 1);
  }
}
