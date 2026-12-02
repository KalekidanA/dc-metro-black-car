/**
 * Prefix a /public asset path with the deploy basePath. GitHub Pages serves
 * this site from /dc-metro-black-car, and next/image does not add basePath
 * to `src` on its own (see node_modules/next/dist/docs/.../basePath.md).
 */
export function assetPath(path: string): string {
  return `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${path}`;
}
