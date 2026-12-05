// Vercel entry point. It runs the bundle that `npm run build` makes
// (dist/app.js), because Vercel cannot run the TypeScript sources directly:
// their imports have no file extensions, which Node's ESM loader rejects.
export { default } from "../dist/app.js";
