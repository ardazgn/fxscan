// POSIX `node:path` for the browser build (path-browserify).
import path from 'path-browserify';

export default path;
export const { resolve, join, relative, basename, dirname, extname, normalize, isAbsolute, sep } = path;
export const posix = path;
