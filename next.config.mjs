import { readFileSync } from 'node:fs';
// Shown inside the app. The number comes from package.json, the build number from GitHub.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const shown = `Version ${version.replace(/\.0$/, '')} (${process.env.NETLIFY ? 'web' : `build ${process.env.GITHUB_RUN_NUMBER ?? 'local'}`})`;
export default { output: 'export', images: { unoptimized: true }, devIndicators: false, env: { NEXT_PUBLIC_VERSION: shown } };
