import { expect, test } from 'claude-code/testing'
import { BASH_CAP, capCard, capLimits, cutOutput, cutTestOutput, deleteArgv, isTestRun, outDir, TEST_OVER } from './bashcut'

const PATH = '/sp/company-out/t1.txt'
const CAP = { ...BASH_CAP, path: PATH }
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

// Numbered lines, so any two parts of the text differ.
function lines(chars: number, from = 0): string {
  let s = ''
  for (let i = from; s.length < chars; i++) s += `line ${String(i).padStart(6, '0')} ok\n`
  return s.slice(0, chars)
}

test('golden: 40 KB keeps the head, the tail, the error line and the marker', () => {
  // 1333 whole lines of 15 chars, then the error line, then more lines.
  const text = lines(19_995) + 'Error: boom\n' + lines(40_000 - 19_995 - 12, 5000)
  expect(text.length).toBe(40_000)
  const c = cutOutput(text, CAP)
  const marker = `\n[company: 30 KB cut. Full output: ${PATH}]\n`
  expect(c.text).toBe(text.slice(0, 5000) + marker + 'Error: boom\n' + text.slice(-5000))
  expect(c).toMatchObject({ cut: true, originalChars: 40_000, keptChars: c.text.length })
})

test('30,001 chars just over a 30,000 threshold: head and tail do not overlap', () => {
  const text = lines(30_001)
  const c = cutOutput(text, { over: 30_000, head: 12_000, tail: 12_000, keepLines: 40, path: PATH })
  expect(c.text).toBe(text.slice(0, 12_000) + `\n[company: 6 KB cut. Full output: ${PATH}]\n` + text.slice(-12_000))
  // The active threshold, one char over.
  const d = cutOutput(lines(BASH_CAP.over + 1), CAP)
  expect(d.text.startsWith(lines(BASH_CAP.over + 1).slice(0, 5000))).toBe(true)
  expect(d.text.endsWith(lines(BASH_CAP.over + 1).slice(-5000))).toBe(true)
  expect(d.keptChars).toBeLessThan(d.originalChars)
})

test('head and tail that would cover the whole text leave it unchanged', () => {
  const text = lines(150)
  expect(cutOutput(text, { over: 100, head: 80, tail: 80, keepLines: 40 })).toEqual({ text, cut: false, originalChars: 150, keptChars: 150 })
})

test('a surrogate pair at a cut point stays whole', () => {
  const pair = '\u{1F600}'
  // A pair across the head's end (4999-5000) and one across the tail's start.
  const text = 'a'.repeat(4999) + pair + 'b'.repeat(10_000) + pair + 'c'.repeat(4999)
  const c = cutOutput(text, CAP)
  expect(c.cut).toBe(true)
  expect(LONE.test(c.text)).toBe(false)
  expect(c.text.startsWith('a'.repeat(4999) + '\n[company:')).toBe(true)
  expect(c.text.endsWith(']\n' + 'c'.repeat(4999))).toBe(true)
  // A long error line is cut to a window; its edges keep pairs whole too.
  const long = pair.repeat(400) + ' fatal: disk ' + pair.repeat(400)
  const d = cutOutput(lines(8000) + long + '\n' + lines(8000, 9000), CAP)
  expect(d.text).toContain('fatal: disk')
  expect(LONE.test(d.text)).toBe(false)
})

test('an error line wholly in the head, its newline at the cut, is not kept twice', () => {
  const text = 'a'.repeat(4989) + 'Error: boom' + '\n' + lines(10_000)
  expect(text.indexOf('\n')).toBe(5000)
  expect(cutOutput(text, CAP).text.split('Error: boom')).toHaveLength(2)
})

test('a cut that would not make the text shorter leaves it unchanged', () => {
  // Long error lines all through: the middle lines kept and the marker outweigh what is cut.
  const text = ('error ' + 'x'.repeat(284) + '\n').repeat(42)
  expect(text.length).toBeGreaterThan(BASH_CAP.over)
  expect(cutOutput(text, CAP)).toEqual({ text, cut: false, originalChars: text.length, keptChars: text.length })
})

test('a huge single line with an error word is still cut', () => {
  const text = 'x'.repeat(10_000) + ' error ' + 'y'.repeat(10_000)
  const c = cutOutput(text, CAP)
  expect(c.cut).toBe(true)
  expect(c.text).toContain(' error ')
  expect(c.keptChars).toBeLessThan(11_000)
})

test('at most keepLines error lines are kept, any case of each word', () => {
  const words = ['ERROR', 'Failed', 'Exception', 'Traceback', 'FATAL']
  const bad = Array.from({ length: 50 }, (_, i) => `${words[i % 5]} ${i}`).join('\n')
  const c = cutOutput(lines(6000) + bad + '\n' + lines(6000, 9000), CAP)
  const kept = c.text.split('\n').filter((l) => /^(ERROR|Failed|Exception|Traceback|FATAL) \d+$/.test(l))
  expect(kept).toEqual(bad.split('\n').slice(0, 40))
})

test('no path: the marker says not saved', () => {
  const c = cutOutput(lines(20_000), BASH_CAP)
  expect(c.text).toContain('\n[company: 10 KB cut. Full output: not saved]\n')
})

test('output at the threshold passes unchanged', () => {
  const text = lines(BASH_CAP.over)
  expect(cutOutput(text, CAP)).toEqual({ text, cut: false, originalChars: BASH_CAP.over, keptChars: BASH_CAP.over })
})

test('economy halves the limits', () => {
  expect(capLimits(false)).toEqual(BASH_CAP)
  expect(capLimits(true)).toEqual({ over: 6000, head: 2500, tail: 2500, keepLines: 40 })
})

test('the card says what Claude sees and where the full output is', () => {
  expect(capCard(24_300, 410_000, '/sp/company-out/t1.txt')).toBe('Output cap: Claude sees 24 KB of 410 KB. The full output is in /sp/company-out/t1.txt.')
  expect(capCard(10_100, 20_000)).toBe('Output cap: Claude sees 10 KB of 20 KB. The full output is not in a file.')
})

test('outputs go only under an absolute scratchpad', () => {
  expect(outDir('/tmp/s/scratchpad')).toBe('/tmp/s/scratchpad/company-out')
  expect(outDir('/tmp/s/scratchpad/')).toBe('/tmp/s/scratchpad/company-out')
  expect(outDir('C:\\Users\\a\\scratchpad')).toBe('C:\\Users\\a\\scratchpad/company-out')
  expect(outDir('scratchpad')).toBeUndefined()
  expect(outDir('')).toBeUndefined()
  expect(outDir(undefined)).toBeUndefined()
})

test('the delete command: rm, or cmd rmdir with backslashes only on Windows', () => {
  expect(deleteArgv('/sp/company-out', 'linux')).toEqual(['rm', '-rf', '--', '/sp/company-out'])
  expect(deleteArgv('/sp/company-out', 'wsl')).toEqual(['rm', '-rf', '--', '/sp/company-out'])
  expect(deleteArgv('/sp/company-out', undefined)).toEqual(['rm', '-rf', '--', '/sp/company-out'])
  expect(deleteArgv(outDir('C:\\Users\\a b\\scratchpad')!, 'windows')).toEqual(['cmd', '/d', '/c', 'rmdir', '/s', '/q', 'C:\\Users\\a b\\scratchpad\\company-out'])
})

test('test runners are detected in every listed form', () => {
  for (const c of [
    'npm test', 'npm run test', 'npm test -- --watch=false', 'pnpm test', 'yarn test', 'pytest -x tests/', 'python -m pytest', 'python3 -m pytest -q',
    'go test ./...', 'cargo test --all', 'phpunit', 'vendor/bin/phpunit', './vendor/bin/phpunit --filter X', 'php artisan test', 'artisan test',
    'env CI=1 npm test', 'CI=1 FOO=2 pytest', 'npx pnpm test', 'uv run pytest', 'php vendor/bin/phpunit', 'env A=1 uv run python -m pytest',
    'docker compose exec app php artisan test', 'docker compose exec -T app ./vendor/bin/phpunit', 'docker-compose run --rm app pytest', './vendor/bin/sail artisan test', 'sail test',
    'pest', './vendor/bin/pest --parallel', 'npm run test:unit', 'npx jest', 'npx vitest', 'npx vitest run', 'time npm test', 'timeout 600 pytest', 'php -d memory_limit=-1 artisan test',
    'python3.12 -m pytest', '(cd x && npm test)', 'npm test; echo $?', 'pytest || true', 'pytest; exit 1', 'npm install && npm test',
  ]) expect([c, isTestRun(c)]).toEqual([c, true])
  for (const c of ['docker compose up -d', 'sail up', 'docker ps', "bash -c 'npm test'", 'composer test', 'npm test && npm run build', 'npm install', 'go build ./...', 'cat test.log', 'npm run build', 'echo pytest', 'cargo build', 'make test', 'ls tests']) expect([c, isTestRun(c)]).toEqual([c, false])
})

test('chained command: the last segment counts only when it is the one test runner', () => {
  expect(isTestRun('cd x && npm test')).toBe(true)
  expect(isTestRun('cd x; pytest -q')).toBe(true)
  expect(isTestRun('cd x && npm test | tee out.log')).toBe(true)
  expect(isTestRun('npm test && pytest')).toBe(false)
  expect(isTestRun('npm test && echo done')).toBe(true)
  expect(isTestRun('npm test && git push')).toBe(false)
  expect(isTestRun('npm test || npm test')).toBe(false)
})

// 100 tail lines of 20 chars, so the tail alone stays small.
const tail100 = lines(1999, 90_000).split('\n').slice(0, 100).join('\n')
test('test output of 8,192 chars stays, 8,193 is cut', () => {
  expect(TEST_OVER).toBe(8192)
  const a = lines(8192)
  expect(cutTestOutput(a, PATH)).toEqual({ text: a, cut: false, originalChars: 8192, keptChars: 8192 })
  expect(cutTestOutput(lines(8193), PATH).cut).toBe(true)
})

test('test output keeps failure lines before the tail, the last 100 lines, and a note', () => {
  const text = lines(6000) + 'FAIL tests/a.test.ts\n' + lines(6000, 500) + '  AssertionError: x\n' + tail100
  const all = text.split('\n')
  const c = cutTestOutput(text, PATH)
  expect(c.cut).toBe(true)
  const note = `[company: ${all.length - 100 - 2} lines cut. Full output: ${PATH}]\n`
  expect(c.text).toBe(note + 'FAIL tests/a.test.ts\n  AssertionError: x\n' + all.slice(-100).join('\n'))
  expect(c).toMatchObject({ originalChars: text.length, keptChars: c.text.length })
})

test('at most the LAST 200 matching lines are kept, in order', () => {
  const text = Array.from({ length: 400 }, (_, i) => `error ${i}`).join('\n') + '\n' + lines(9000)
  const c = cutTestOutput(text, PATH)
  const kept = c.text.split('\n').filter((l) => l.startsWith('error '))
  expect(kept).toHaveLength(200)
  expect(kept[0]).toBe('error 200')
  expect(kept[199]).toBe('error 399')
  // Without a path the note says so.
  expect(cutTestOutput(text, undefined).text).toContain('Full output: not saved]')
})

test('a surrogate pair stays whole in a windowed failure line', () => {
  const pair = '\u{1F600}'
  const text = pair.repeat(400) + ' fatal: disk ' + pair.repeat(400) + '\n' + lines(9000)
  expect(LONE.test(cutTestOutput(text, PATH).text)).toBe(false)
})

test('noise lines that match do not push out the FAILED headers near the end', () => {
  const noise = Array.from({ length: 300 }, (_, i) => `  ok it returns validation error ${i}`).join('\n') + '\n'
  const fails = Array.from({ length: 10 }, (_, i) => `  FAILED  T${i} > it works\n  Failed asserting that 500 is identical to 200.\n  at tests/T${i}.php:${i}`).join('\n') + '\n'
  const sum = Array.from({ length: 100 }, (_, i) => `  summary ${i}`).join('\n')
  const c = cutTestOutput(noise + fails + sum, PATH)
  expect(c.cut).toBe(true)
  expect(c.text.match(/FAILED {2}T\d/g)).toHaveLength(10)
})

test('the cut stays within the cap: a heavy tail loses its oldest lines, failure lines come newest first', () => {
  const tail = Array.from({ length: 100 }, (_, i) => `x${i} `.padEnd(250, 'y')).join('\n')
  const text = Array.from({ length: 50 }, (_, i) => `ok ${i}`).join('\n') + '\n' + tail
  expect(text.length).toBeGreaterThan(25_000)
  const c = cutTestOutput(text, PATH)
  expect(c.cut).toBe(true)
  expect(c.keptChars).toBeLessThanOrEqual(BASH_CAP.over)
  expect(c.text.endsWith(tail.split('\n').slice(-1)[0]!)).toBe(true)
  // Many failure lines: the newest fit, the oldest go.
  const many = Array.from({ length: 200 }, (_, i) => `error ${String(i).padStart(3, '0')} ${'z'.repeat(100)}`).join('\n') + '\n' + lines(9000)
  const d = cutTestOutput(many, PATH)
  expect(d.keptChars).toBeLessThanOrEqual(BASH_CAP.over)
  expect(d.text).toContain('error 199')
  expect(d.text).not.toContain('error 000')
  // A smaller cap (economy) holds too.
  expect(cutTestOutput(many, PATH, 6000).keptChars).toBeLessThanOrEqual(6000)
})

test('a final newline is not a line: the tail holds 100 real lines', () => {
  const text = Array.from({ length: 1000 }, (_, i) => `line ${i} ok`).join('\n') + '\n'
  const c = cutTestOutput(text, PATH)
  expect(c.text.split('\n').filter((l) => l.startsWith('line '))).toHaveLength(100)
  expect(c.text.endsWith('line 999 ok\n')).toBe(true)
})

test('docker and sail: only the launched command counts, not a word that names a runner', () => {
  for (const c of ['docker compose exec app composer require --dev pestphp/pest', 'sail npm i -D jest', 'docker logs app | grep pytest', 'docker compose exec app ls vendor/bin/phpunit', 'sail composer require --dev pestphp/pest'])
    expect([c, isTestRun(c)]).toEqual([c, false])
  for (const c of ['docker compose exec -w /app app pytest', 'docker exec -e A=1 web php artisan test', 'docker run --rm img npm test', 'sail pest']) expect([c, isTestRun(c)]).toEqual([c, true])
})

test('an echo with a command substitution is not a trivial tail', () => {
  expect(isTestRun('pytest; echo "$(cat big.log)"')).toBe(false)
  expect(isTestRun('pytest; echo `cat big.log`')).toBe(false)
  expect(isTestRun('pytest; echo done')).toBe(true)
})

test('one huge last line is windowed to the cap', () => {
  const c = cutTestOutput(`ok\n${'x'.repeat(30_000)}`, PATH)
  expect(c.cut).toBe(true)
  expect(c.keptChars).toBeLessThanOrEqual(BASH_CAP.over)
})
