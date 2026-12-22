// Every route the Express app answers, for the tests that sweep them all
// (route-sweep.test.ts, cross-household.test.ts).
import app from '../../src/app.js';

type Layer = {
  rawPath?: string | string[];
  route?: { path: string | string[]; methods: Record<string, boolean> };
  handle?: { stack?: Layer[] };
};

/** Every «METHOD /path» the app answers, with the mount paths joined in, sorted. */
export function routes(): string[] {
  const found = new Set<string>();
  const join = (prefix: string, path: string) => (path === '/' ? prefix || '/' : prefix + path);
  const walk = (stack: Layer[], prefix: string) => {
    for (const layer of stack) {
      if (layer.route) {
        for (const path of [layer.route.path].flat()) {
          for (const method of Object.keys(layer.route.methods)) {
            if (method !== '_all') found.add(`${method.toUpperCase()} ${join(prefix, path)}`);
          }
        }
      } else if (layer.handle?.stack) {
        for (const path of [layer.rawPath ?? '/'].flat()) walk(layer.handle.stack, join(prefix, path));
      }
    }
  };
  walk((app as unknown as { router: { stack: Layer[] } }).router.stack, '');
  return [...found].sort();
}

/** «METHOD /path» → its method in lower case and its path. */
export function split(key: string): { verb: 'get' | 'post' | 'put' | 'patch' | 'delete'; path: string } {
  const [method = '', path = ''] = key.split(' ');
  return { verb: method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete', path };
}
