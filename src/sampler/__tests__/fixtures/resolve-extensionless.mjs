// Lets a unit test import a source file whose own imports have no extension (the app is bundled, Node is not): './x' resolves to './x.js' / '.mjs'.
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context); } catch (error) {
    if (!/^\\.\\.?\\//.test(specifier)) throw error;
    for (const ext of ['.js', '.mjs']) { try { return await next(specifier + ext, context); } catch { /* next */ } }
    throw error;
  }
}`), import.meta.url);
