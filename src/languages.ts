/** Language detection (by extension / file name) and lazy grammar loaders (one chunk each). */
export interface LangDef {
  id: string; // shiki language id
  name: string; // shown in the status bar
  load: () => Promise<unknown>;
  exts: string[];
  names?: string[]; // exact lower-case file names
}

const L = (id: string, name: string, load: () => Promise<unknown>, exts: string[], names?: string[]): LangDef => ({ id, name, load, exts, names });

export const LANGS: LangDef[] = [
  L('javascript', 'JavaScript', () => import('shiki/langs/javascript.mjs'), ['js', 'mjs', 'cjs']),
  L('jsx', 'JavaScript React', () => import('shiki/langs/jsx.mjs'), ['jsx']),
  L('typescript', 'TypeScript', () => import('shiki/langs/typescript.mjs'), ['ts', 'mts', 'cts']),
  L('tsx', 'TypeScript React', () => import('shiki/langs/tsx.mjs'), ['tsx']),
  L('json', 'JSON', () => import('shiki/langs/json.mjs'), ['json', 'map', 'webmanifest', 'lock'], ['.babelrc']),
  L('jsonc', 'JSON with Comments', () => import('shiki/langs/jsonc.mjs'), ['jsonc', 'code-workspace'], ['tsconfig.json', 'jsconfig.json']),
  L('html', 'HTML', () => import('shiki/langs/html.mjs'), ['html', 'htm', 'xhtml']),
  L('css', 'CSS', () => import('shiki/langs/css.mjs'), ['css']),
  L('scss', 'SCSS', () => import('shiki/langs/scss.mjs'), ['scss']),
  L('less', 'Less', () => import('shiki/langs/less.mjs'), ['less']),
  L('python', 'Python', () => import('shiki/langs/python.mjs'), ['py', 'pyw', 'pyi']),
  L('markdown', 'Markdown', () => import('shiki/langs/markdown.mjs'), ['md', 'markdown', 'mdown']),
  L('yaml', 'YAML', () => import('shiki/langs/yaml.mjs'), ['yml', 'yaml']),
  L('toml', 'TOML', () => import('shiki/langs/toml.mjs'), ['toml']),
  L('xml', 'XML', () => import('shiki/langs/xml.mjs'), ['xml', 'svg', 'plist', 'xsd', 'xsl', 'xaml']),
  L('shellscript', 'Shell Script', () => import('shiki/langs/shellscript.mjs'), ['sh', 'bash', 'zsh'], ['.bashrc', '.zshrc', '.zprofile', '.bash_profile']),
  L('c', 'C', () => import('shiki/langs/c.mjs'), ['c', 'h']),
  L('cpp', 'C++', () => import('shiki/langs/cpp.mjs'), ['cpp', 'cc', 'cxx', 'hpp', 'hh', 'hxx']),
  L('csharp', 'C#', () => import('shiki/langs/csharp.mjs'), ['cs']),
  L('objective-c', 'Objective-C', () => import('shiki/langs/objective-c.mjs'), ['m', 'mm']),
  L('java', 'Java', () => import('shiki/langs/java.mjs'), ['java']),
  L('kotlin', 'Kotlin', () => import('shiki/langs/kotlin.mjs'), ['kt', 'kts']),
  L('scala', 'Scala', () => import('shiki/langs/scala.mjs'), ['scala', 'sbt']),
  L('swift', 'Swift', () => import('shiki/langs/swift.mjs'), ['swift']),
  L('go', 'Go', () => import('shiki/langs/go.mjs'), ['go']),
  L('rust', 'Rust', () => import('shiki/langs/rust.mjs'), ['rs']),
  L('php', 'PHP', () => import('shiki/langs/php.mjs'), ['php']),
  L('ruby', 'Ruby', () => import('shiki/langs/ruby.mjs'), ['rb', 'rake', 'gemspec'], ['gemfile', 'rakefile']),
  L('perl', 'Perl', () => import('shiki/langs/perl.mjs'), ['pl', 'pm']),
  L('lua', 'Lua', () => import('shiki/langs/lua.mjs'), ['lua']),
  L('dart', 'Dart', () => import('shiki/langs/dart.mjs'), ['dart']),
  L('r', 'R', () => import('shiki/langs/r.mjs'), ['r']),
  L('haskell', 'Haskell', () => import('shiki/langs/haskell.mjs'), ['hs']),
  L('sql', 'SQL', () => import('shiki/langs/sql.mjs'), ['sql']),
  L('graphql', 'GraphQL', () => import('shiki/langs/graphql.mjs'), ['graphql', 'gql']),
  L('vue', 'Vue', () => import('shiki/langs/vue.mjs'), ['vue']),
  L('svelte', 'Svelte', () => import('shiki/langs/svelte.mjs'), ['svelte']),
  L('powershell', 'PowerShell', () => import('shiki/langs/powershell.mjs'), ['ps1', 'psm1']),
  L('diff', 'Diff', () => import('shiki/langs/diff.mjs'), ['diff', 'patch']),
  L('ini', 'INI', () => import('shiki/langs/ini.mjs'), ['ini', 'cfg', 'conf', 'properties', 'env'], ['.editorconfig', '.gitconfig']),
  L('docker', 'Dockerfile', () => import('shiki/langs/docker.mjs'), ['dockerfile'], ['dockerfile']),
  L('make', 'Makefile', () => import('shiki/langs/make.mjs'), ['mk'], ['makefile', 'gnumakefile']),
  L('latex', 'LaTeX', () => import('shiki/langs/latex.mjs'), ['tex', 'sty', 'cls']),
];

const byId = new Map(LANGS.map((l) => [l.id, l]));
const byExt = new Map<string, LangDef>();
const byName = new Map<string, LangDef>();
for (const l of LANGS) {
  for (const e of l.exts) byExt.set(e, l);
  for (const n of l.names ?? []) byName.set(n, l);
}

export function getLang(id: string | null): LangDef | undefined {
  return id ? byId.get(id) : undefined;
}

/** Returns the shiki language id for a file name, or null for plain text. */
export function detectLang(fileName: string): string | null {
  const base = (fileName.split('/').pop() ?? fileName).toLowerCase();
  const hit = byName.get(base);
  if (hit) return hit.id;
  const dot = base.lastIndexOf('.');
  if (dot >= 0) return byExt.get(base.slice(dot + 1))?.id ?? null;
  return null;
}

export function langDisplayName(id: string | null): string {
  return getLang(id)?.name ?? 'Plain Text';
}
