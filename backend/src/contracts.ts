// The shared API contracts (shared/contracts): zod schemas and their types.
// Routes parse input with the schemas (http/parse.ts); responses are checked
// against them in the API tests. The image copies shared/contracts/src and
// installs its one dependency, zod, next to it (Dockerfile).
export * from '../../shared/contracts/src/index.ts';
