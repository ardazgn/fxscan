// Minimal `node:os` for the browser build: fengari asks for the platform to pick path separators.
export function platform(): string {
  return 'linux';
}
export function tmpdir(): string {
  return '/tmp';
}
export const EOL = '\n';
export default { platform, tmpdir, EOL };
