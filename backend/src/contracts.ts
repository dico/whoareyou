// The shared API contracts (shared/contracts), as types only for now.
// `import type` is erased when Node strips types, so nothing from shared/ or
// zod is loaded at runtime. The schemas themselves come into the backend in
// phase 3, when routes start validating with them (zod becomes a runtime
// dependency then, and the image copies shared/contracts).
export type * from '../../shared/contracts/src/index.ts';
