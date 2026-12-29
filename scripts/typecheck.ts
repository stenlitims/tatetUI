/**
 * Перевірка типів, яка справді бачить .vue.
 *
 * Причина існування: `nuxt typecheck` запускає vue-tsc, а той підміняє
 * fs.readFileSync і чекає, що require() прочитає пропатчений tsc. У Node так
 * і є; Bun вантажить модулі нативно, повз fs, — патч не діє, .vue просто не
 * потрапляють у програму, і команда завжди зелена. На машині без Node
 * помилку типу в будь-якому компоненті не ловило НІЩО.
 *
 * Тут той самий рушій (@vue/language-core), але через програмний API, тож
 * результат однаковий у Node і Bun. Пакети беруться через vue-tsc — окремих
 * залежностей не з'являється, і версії не можуть розійтися.
 *
 * Третій прохід — ті самі компоненти й демо під tsconfig звичайного проєкту на
 * Vite (scripts/tsconfig.copy.json): саме туди їх копіюють.
 *
 * Запуск: bun run typecheck
 */

import { createRequire } from 'node:module'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const fromRoot = createRequire(import.meta.url)
const fromVueTsc = createRequire(fromRoot.resolve('vue-tsc/package.json'))

const ts = fromRoot('typescript') as typeof import('typescript')
const vue = fromVueTsc('@vue/language-core')
const { proxyCreateProgram } = fromVueTsc('@volar/typescript')

const formatHost = {
  getCanonicalFileName: (name: string) => name,
  getCurrentDirectory: () => ROOT,
  getNewLine: () => '\n',
}

async function countVue(dir: string): Promise<number> {
  let count = 0
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) count += await countVue(join(dir, entry.name))
    else if (entry.name.endsWith('.vue')) count += 1
  }
  return count
}

function check(configPath: string) {
  // Хелпер Vue віддає лише vueCompilerOptions: каталогів він навмисно не читає.
  // Список файлів розбираємо самі, дозволивши TypeScript розширення .vue.
  const { vueOptions } = vue.createParsedCommandLine(ts, ts.sys, configPath)
  const parsed = ts.parseJsonSourceFileConfigFileContent(
    ts.readJsonConfigFile(configPath, ts.sys.readFile),
    ts.sys,
    dirname(configPath),
    {},
    configPath,
    undefined,
    (vue.getAllExtensions(vueOptions) as string[]).map((extension) => ({
      extension: extension.replace(/^\./, ''),
      isMixedContent: true,
      scriptKind: ts.ScriptKind.Deferred,
    })),
  )
  // allowNonTsExtensions — інакше кожен .vue у списку дає TS6054.
  const options = {
    ...parsed.options,
    noEmit: true,
    composite: false,
    incremental: false,
    allowNonTsExtensions: true,
  }

  const createProgram = proxyCreateProgram(ts, ts.createProgram, (_ts: unknown, opts: { options: object }) => ({
    languagePlugins: [vue.createVueLanguagePlugin(ts, opts.options, vueOptions, (id: string) => id)],
  }))
  const program = createProgram({
    rootNames: parsed.fileNames,
    options,
    host: ts.createCompilerHost(options),
  }) as import('typescript').Program

  const sources = program.getSourceFiles().filter((file) => !file.fileName.includes('/node_modules/'))
  return {
    diagnostics: [...parsed.errors, ...ts.getPreEmitDiagnostics(program)],
    vueFiles: sources.filter((file) => file.fileName.endsWith('.vue')).length,
  }
}

const { references } = JSON.parse(
  (await readFile(join(ROOT, 'tsconfig.json'), 'utf8')).replace(/^\s*\/\/.*$/gm, ''),
) as { references: { path: string }[] }

let errorCount = 0
let vueFiles = 0

for (const { path } of [...references, { path: 'scripts/tsconfig.copy.json' }]) {
  const result = check(join(ROOT, path))
  vueFiles = Math.max(vueFiles, result.vueFiles)
  // Спільні файли входять у кілька проєктів, але помилка там одна й та сама
  // лише для однакових опцій — тому друкуємо все, із назвою проєкту.
  if (result.diagnostics.length) {
    errorCount += result.diagnostics.length
    console.error(`\n${relative(ROOT, join(ROOT, path))}`)
    console.error(ts.formatDiagnosticsWithColorAndContext(result.diagnostics, formatHost))
  }
}

/*
 * Зелений результат мусить доводити, що компоненти ПЕРЕВІРЕНО. Саме мовчазний
 * нуль .vue і приховував поломку: команда завершувалась успішно, бо їй не
 * було чого перевіряти.
 */
const onDisk = await countVue(join(ROOT, 'app'))
if (vueFiles < onDisk) {
  console.error(`\n✗ Перевірено ${vueFiles} із ${onDisk} .vue — результат не можна вважати повним`)
  process.exit(1)
}

if (errorCount) {
  console.error(`\n✗ Помилок типів: ${errorCount}`)
  process.exit(1)
}
console.log(`✓ Типи: ${vueFiles} .vue і всі .ts без помилок, скопійовані у Vite — теж`)
