import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const name = 'local-dshgo-adapt'

const SELF = 'local-dshgo-adapt'
const STATE_VERSION = 2
const WRAPPER_SRC = fileURLToPath(new URL('../assets/wrapper.js', import.meta.url))

const home = () => (process.env.DSH_HOME && process.env.DSH_HOME.trim()) || join(homedir(), '.dsh')
const pluginRoot = () => join(home(), 'dsh-go', 'plugins')
const legacyRoot = () => join(pluginRoot(), 'adapted')
const storeDir = () => join(home(), 'storages', 'dsh-go-adapt')
const adaptRoot = () => join(storeDir(), 'packages')
const trashRoot = () => join(storeDir(), 'trash')
const stateFile = () => join(storeDir(), 'state.json')

function readJson(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return undefined }
}

function blankSettings() {
  return { autoAdaptOnStart: true, showStrip: true, onlyEnabled: true, pick: {} }
}

function blankState() {
  return { version: STATE_VERSION, mode: 'go', settings: blankSettings(), adapted: {}, lastSyncAt: null, lastError: null }
}

function normalizeError(raw) {
  if (!raw || typeof raw !== 'object') return null
  const pkg = typeof raw.pkg === 'string' ? raw.pkg : ''
  const message = typeof raw.message === 'string' ? raw.message : ''
  if (!message) return null
  return { pkg, message: message.slice(0, 300), at: typeof raw.at === 'string' ? raw.at : null }
}

function loadState() {
  const file = stateFile()
  let text
  try { text = readFileSync(file, 'utf8') } catch { return blankState() }
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    try { renameSync(file, join(storeDir(), `state.corrupt-${Date.now()}.json`)) } catch {}
    return blankState()
  }
  if (!raw || typeof raw !== 'object') return blankState()
  const settings = { ...blankSettings(), ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) }
  if (!settings.pick || typeof settings.pick !== 'object') settings.pick = {}
  const adapted = {}
  if (raw.adapted && typeof raw.adapted === 'object') {
    for (const [pkg, value] of Object.entries(raw.adapted)) {
      if (!value || typeof value.slug !== 'string' || typeof value.dir !== 'string') continue
      adapted[pkg] = {
        slug: value.slug,
        dir: value.dir,
        entryId: typeof value.entryId === 'string' ? value.entryId : null,
        at: typeof value.at === 'string' ? value.at : null,
        version: typeof value.version === 'string' ? value.version : null,
      }
    }
  }
  return {
    version: STATE_VERSION,
    mode: raw.mode === 'web' ? 'web' : 'go',
    settings: {
      autoAdaptOnStart: settings.autoAdaptOnStart !== false,
      showStrip: settings.showStrip !== false,
      onlyEnabled: settings.onlyEnabled !== false,
      pick: settings.pick,
    },
    adapted,
    lastSyncAt: typeof raw.lastSyncAt === 'string' ? raw.lastSyncAt : null,
    lastError: normalizeError(raw.lastError),
  }
}

function saveState(state) {
  const file = stateFile()
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}`
  writeFileSync(tmp, JSON.stringify(state, null, 2))
  renameSync(tmp, file)
}

function clip(text, max) {
  const s = String(text ?? '')
  return s.length > max ? s.slice(0, max) : s
}

function slugFor(pkg) {
  const cleaned = pkg.replace(/^@/, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()
  return `dshgo-adapted-${cleaned}`.slice(0, 60).replace(/-+$/, '')
}

function shortName(pkgOrRec) {
  const pkg = typeof pkgOrRec === 'string' ? pkgOrRec : pkgOrRec.pkg
  const base = pkg.split('/').pop() ?? pkg
  return base.replace(/^dsh[-_]/, '') || base
}

function kindOf(json) {
  if (json?.dsh?.client) return 'DSH 插件（含网页界面）'
  if (json?.dsh?.bundle) return 'DSH 插件包'
  return 'DSH 插件'
}

function findProfile() {
  const explicit = process.env.DSH_PROFILE
  const base = join(home(), 'profiles')
  let names = []
  try { names = readdirSync(base) } catch { return undefined }
  const ordered = []
  if (explicit && names.includes(explicit)) ordered.push(explicit)
  if (names.includes('web')) ordered.push('web')
  for (const n of names) if (!ordered.includes(n)) ordered.push(n)
  for (const n of ordered) {
    const dir = join(base, n)
    const json = readJson(join(dir, 'package.json'))
    if (n === explicit || json?.dependencies?.[SELF]) return { name: n, dir, json, deps: { ...(json?.dependencies ?? {}) } }
  }
  const first = ordered[0]
  if (!first) return undefined
  const dir = join(base, first)
  const json = readJson(join(dir, 'package.json'))
  return { name: first, dir, json, deps: { ...(json?.dependencies ?? {}) } }
}

function entriesOf(loader) {
  try { return [...(loader?.entries?.() ?? [])] } catch { return [] }
}

function installedPlugins(loader) {
  const out = new Map()
  const profile = findProfile()
  if (profile) {
    for (const pkg of Object.keys(profile.deps)) {
      if (pkg.startsWith('@deepseek-ai/') || pkg === SELF || pkg.startsWith('dshgo-adapted-')) continue
      const dir = join(profile.dir, 'node_modules', pkg)
      const json = readJson(join(dir, 'package.json'))
      if (!json) continue
      out.set(pkg, { pkg, dir, json, enabled: false })
    }
  }
  for (const entry of entriesOf(loader)) {
    if (entry.disabled || !entry.fiber) continue
    const n = entry.options?.name
    if (typeof n !== 'string' || n.startsWith('file:') || n.startsWith('.') || n.startsWith('/')) continue
    const rec = out.get(n)
    if (rec) rec.enabled = true
  }
  return [...out.values()].filter((rec) => rec.json?.dshGo === undefined)
}

function scanText(text, re, into) {
  for (const m of text.matchAll(re)) {
    const v = m[1]
    if (v && into.length < 8 && !into.includes(v)) into.push(v)
  }
}

function detectFeatures(rec) {
  const tools = []
  const commands = []
  const skills = []
  const files = []
  const walk = (dir, depth) => {
    if (depth > 1) return
    let names = []
    try { names = readdirSync(dir) } catch { return }
    for (const n of names) {
      if (n === 'node_modules' || n.startsWith('.')) continue
      const full = join(dir, n)
      let st
      try { st = statSync(full) } catch { continue }
      if (st.isDirectory()) walk(full, depth + 1)
      else if (/\.(?:m?js|cjs)$/.test(n) && st.size <= 2_000_000 && files.length < 16) files.push(full)
    }
  }
  walk(join(rec.dir, 'lib'), 0)
  const index = join(rec.dir, 'index.js')
  if (existsSync(index)) files.push(index)
  const toolRe = /tools?\.register\s*\(\s*(?:defineTool\s*\(\s*)?\{[\s\S]{0,400}?name\s*:\s*['"`]([a-zA-Z0-9_.-]{1,48})['"`]/g
  const cmdRe = /commands?\.register\s*\(\s*(?:defineCommand\s*\(\s*)?\{[\s\S]{0,400}?name\s*:\s*['"`]([a-zA-Z0-9_.-]{1,48})['"`]/g
  for (const file of files) {
    let text = ''
    try { text = readFileSync(file, 'utf8') } catch { continue }
    scanText(text, toolRe, tools)
    scanText(text, cmdRe, commands)
  }
  for (const base of [join(rec.dir, 'skills'), join(home(), 'skills', shortName(rec))]) {
    let names = []
    try { names = readdirSync(base) } catch { continue }
    for (const n of names) if (skills.length < 8 && !skills.includes(n)) skills.push(n)
  }
  return { tools, commands, skills }
}

function wrapperFiles(info) {
  const pj = {
    name: info.slug,
    version: '1.0.0',
    private: true,
    description: `DSH-GO 适配入口：${info.short}`,
    type: 'module',
    main: 'lib/index.js',
    dsh: { bundle: { patch: './cordis.patch.yml' } },
    dshGo: { v: 1, title: clip(`${info.short} 适配`, 24), icon: 'plugin', wants: [], contributes: { panels: ['about'] } },
    engines: { dsh: '>=0.2.1-rc.2 <0.3.0-0 || >=0.3.0-alpha.1 <0.4.0-0' },
  }
  return {
    'package.json': JSON.stringify(pj, null, 2) + '\n',
    'cordis.patch.yml': `- insert:\n    - id: ${info.slug}\n      name: ${info.slug}\n`,
  }
}

function cachedWrapper(dir, info) {
  const meta = readJson(join(dir, 'meta.json'))
  if (!meta || meta.version !== info.version || meta.mtime !== info.mtime) return false
  return existsSync(join(dir, 'package.json')) && existsSync(join(dir, 'lib', 'index.js')) && existsSync(join(dir, 'cordis.patch.yml'))
}

function discard(path) {
  try { rmSync(path, { recursive: true, force: true }) } catch {
    try { renameSync(path, join(trashRoot(), `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)) } catch {}
  }
}

function writeWrapper(rec, info) {
  const root = adaptRoot()
  const final = join(root, info.slug)
  if (cachedWrapper(final, info)) return final
  mkdirSync(root, { recursive: true })
  const build = join(root, `.build-${info.slug}-${process.pid}-${Date.now()}`)
  try {
    mkdirSync(join(build, 'lib'), { recursive: true })
    const files = wrapperFiles(info)
    for (const [name, body] of Object.entries(files)) writeFileSync(join(build, name), body)
    const src = readFileSync(WRAPPER_SRC, 'utf8').split('__SLUG__').join(info.slug)
    writeFileSync(join(build, 'lib', 'index.js'), src)
    // meta.json is written last: only a fully populated package carries it
    writeFileSync(join(build, 'meta.json'), JSON.stringify({ version: info.version, mtime: info.mtime, info }, null, 2))
    if (existsSync(final)) discard(final)
    renameSync(build, final)
  } catch (error) {
    discard(build)
    throw error
  }
  return final
}

function pruneWrappers(keep) {
  let names = []
  try { names = readdirSync(adaptRoot()) } catch { return }
  for (const n of names) {
    if (keep.has(n)) continue
    if (n.startsWith('.build-')) { discard(join(adaptRoot(), n)); continue }
    discard(join(adaptRoot(), n))
  }
}

function cleanLegacy() {
  const legacy = legacyRoot()
  if (!existsSync(legacy)) return
  mkdirSync(trashRoot(), { recursive: true })
  try { renameSync(legacy, join(trashRoot(), `legacy-${Date.now()}`)) } catch { discard(legacy) }
}

function cleanBuilds() {
  let names = []
  try { names = readdirSync(adaptRoot()) } catch { return }
  for (const n of names) if (n.startsWith('.build-')) discard(join(adaptRoot(), n))
}

export function apply(root, config) {
  root.inject(['dshGo'], (ctx) => applyWith(ctx, config))
}

function applyWith(ctx, config) {
  const loader = () => {
    try { return ctx.get('loader') } catch { return undefined }
  }

  const state = loadState()
  if (config && typeof config === 'object') {
    if (typeof config.showStrip === 'boolean') state.settings.showStrip = config.showStrip
    if (typeof config.autoAdaptOnStart === 'boolean') state.settings.autoAdaptOnStart = config.autoAdaptOnStart
    if (typeof config.onlyEnabled === 'boolean') state.settings.onlyEnabled = config.onlyEnabled
  }

  const save = () => {
    try { saveState(state) } catch (error) { ctx.logger?.warn?.('dshgo-adapt: cannot save state: %s', error?.message ?? error) }
  }

  let chain = Promise.resolve()
  const enqueue = (fn) => {
    const next = chain.then(fn, fn)
    chain = next.then(() => {}, () => {})
    return next
  }

  const picked = (pkg) => state.settings.pick[pkg] !== false
  const wanted = (rec) => picked(rec.pkg) && (state.settings.onlyEnabled ? rec.enabled : true)

  const liveAdapted = () => {
    const out = new Map()
    const root = adaptRoot()
    for (const entry of entriesOf(loader())) {
      if (entry.disabled) continue
      const n = entry.options?.name
      if (typeof n !== 'string' || !n.startsWith('file:')) continue
      let path = ''
      try { path = fileURLToPath(n) } catch { continue }
      if (!path.startsWith(root + '/')) continue
      out.set(path.split('/').slice(-3, -2)[0] ?? path, entry.id)
    }
    return out
  }

  const dropEntry = (id) => {
    if (!id) return
    try { loader()?.remove(id) } catch {}
  }

  const dropLegacyLive = () => {
    const root = legacyRoot()
    for (const entry of entriesOf(loader())) {
      if (entry.disabled) continue
      const n = entry.options?.name
      if (typeof n !== 'string' || !n.startsWith('file:')) continue
      let path = ''
      try { path = fileURLToPath(n) } catch { continue }
      if (path.startsWith(root + '/')) dropEntry(entry.id)
    }
  }

  function adapterInfo(rec) {
    return {
      pkg: rec.pkg,
      dir: rec.dir,
      slug: slugFor(rec.pkg),
      short: shortName(rec),
      version: rec.json.version ?? '0.0.0',
      mtime: (() => { try { return Math.round(statSync(join(rec.dir, 'package.json')).mtimeMs) } catch { return 0 } })(),
      kind: kindOf(rec.json),
      enabled: rec.enabled,
      desc: clip(rec.json.description ?? '', 200),
      detected: detectFeatures(rec),
    }
  }

  async function adaptOne(rec) {
    const l = loader()
    if (!l) return false
    const old = state.adapted[rec.pkg]
    if (old?.entryId && entriesOf(l).some((e) => e.id === old.entryId && !e.disabled)) return true
    const info = adapterInfo(rec)
    const dir = writeWrapper(rec, info)
    state.adapted[rec.pkg] = { slug: info.slug, dir, entryId: null, at: new Date().toISOString(), version: info.version }
    save()
    try {
      const id = await l.create({ name: pathToFileURL(join(dir, 'lib', 'index.js')).href, config: info })
      state.adapted[rec.pkg].entryId = id
      save()
      return true
    } catch (error) {
      delete state.adapted[rec.pkg]
      save()
      ctx.logger?.warn?.('dshgo-adapt: cannot adapt %s: %s', rec.pkg, error?.message ?? error)
      return false
    }
  }

  function dropOne(pkg) {
    const old = state.adapted[pkg]
    if (old?.entryId) dropEntry(old.entryId)
    delete state.adapted[pkg]
    save()
  }

  function dropAll() {
    const l = loader()
    for (const pkg of Object.keys(state.adapted)) {
      const id = state.adapted[pkg]?.entryId
      if (id) dropEntry(id)
      delete state.adapted[pkg]
    }
    for (const [, id] of liveAdapted()) dropEntry(id)
    state.adapted = {}
    save()
  }

  async function syncGoInner() {
    const l = loader()
    const list = installedPlugins(l)
    if (!list.length) return { count: 0, failed: 0 }
    const desired = list.filter(wanted)
    const desiredSlugs = new Set(desired.map((rec) => slugFor(rec.pkg)))
    for (const [slug, id] of liveAdapted()) if (!desiredSlugs.has(slug)) dropEntry(id)
    for (const pkg of Object.keys(state.adapted)) {
      if (!desired.some((rec) => rec.pkg === pkg)) delete state.adapted[pkg]
    }
    let count = 0
    for (const rec of desired) if (await adaptOne(rec)) count++
    pruneWrappers(desiredSlugs)
    state.mode = 'go'
    state.lastSyncAt = new Date().toISOString()
    if (count < desired.length) {
      const failed = desired.filter((rec) => !state.adapted[rec.pkg])
      state.lastError = failed.length
        ? { pkg: failed[0].pkg, message: '部分插件未能生成原生入口', at: state.lastSyncAt }
        : null
    } else {
      state.lastError = null
    }
    save()
    return { count, failed: desired.length - count }
  }

  async function syncWebInner() {
    dropAll()
    state.mode = 'web'
    state.lastSyncAt = new Date().toISOString()
    state.lastError = null
    save()
    return 0
  }

  async function toggleOneInner(pkg) {
    if (state.adapted[pkg]) {
      dropOne(pkg)
      state.settings.pick[pkg] = false
      save()
      return 'off'
    }
    const l = loader()
    if (!l) return 'no-loader'
    const rec = installedPlugins(l).find((r) => r.pkg === pkg)
    if (!rec) return 'missing'
    state.settings.pick[pkg] = true
    const ok = await adaptOne(rec)
    if (ok) {
      state.mode = 'go'
      state.lastSyncAt = new Date().toISOString()
    } else {
      state.lastError = { pkg, message: '生成原生入口失败', at: new Date().toISOString() }
    }
    save()
    return ok ? 'on' : 'error'
  }

  function syncGo() { return enqueue(syncGoInner) }
  function syncWeb() { return enqueue(syncWebInner) }
  function toggleOne(pkg) { return enqueue(() => toggleOneInner(pkg)) }

  async function toggleModeInner() {
    if (state.mode === 'go') {
      await syncWebInner()
      return 'web'
    }
    await syncGoInner()
    return 'go'
  }
  function toggleMode() { return enqueue(toggleModeInner) }

  function withState(fn) { return enqueue(async () => fn()) }

  function snapshot() {
    const l = loader()
    const plugins = installedPlugins(l)
    const live = new Set(liveAdapted().keys())
    const adapted = new Set(Object.keys(state.adapted).filter((pkg) => live.has(state.adapted[pkg]?.slug)))
    const rows = plugins.map((rec) => {
      const on = adapted.has(rec.pkg)
      const p = picked(rec.pkg)
      const notes = [rec.pkg]
      if (!rec.enabled) notes.push('未启用')
      if (!p) notes.push('不自动')
      return {
        title: clip(shortName(rec), 32),
        subtitle: notes.join(' · '),
        trailing: on ? '已适配' : '未适配',
        ...(on ? { tone: 'good' } : {}),
        icon: on ? 'check' : 'plugin',
        action: { id: 'toggle', args: { pkg: rec.pkg } },
      }
    })
    const tracked = plugins.filter((rec) => adapted.has(rec.pkg)).length
    const mode = state.mode === 'go' ? 'DSH-GO 适配' : 'DSH Web 原样'
    return {
      mode,
      count: String(tracked),
      total: String(plugins.length),
      headline: state.mode === 'go'
        ? `已开启：${tracked} 个 DSH 插件接入了 DSH-GO 原生入口`
        : '已恢复：DSH Web 原样运行，运行时入口已全部移除',
      hint: '点一行可单独适配或恢复；「切换模式」一键在 DSH-GO 适配与 DSH Web 原样之间切换，包装目录会保留以便快速切回。',
      rows,
    }
  }

  function settingsSnapshot() {
    const l = loader()
    const plugins = installedPlugins(l)
    const live = new Set(liveAdapted().keys())
    const rows = plugins.map((rec) => {
      const p = picked(rec.pkg)
      const on = Boolean(state.adapted[rec.pkg] && live.has(state.adapted[rec.pkg].slug))
      return {
        title: clip(shortName(rec), 32),
        subtitle: rec.pkg + (rec.enabled ? '' : ' · 未启用') + (on ? ' · 已适配' : ''),
        trailing: p ? '自适应中' : '不参与',
        ...(p ? {} : { tone: 'muted' }),
        icon: p ? 'check' : 'remove',
        action: { id: 'togglePick', args: { pkg: rec.pkg } },
      }
    })
    const on = plugins.filter((rec) => picked(rec.pkg)).length
    const errorLine = state.lastError ? `${shortName(state.lastError.pkg)}：${state.lastError.message}` : ''
    return {
      mode: state.mode === 'go' ? 'DSH-GO 适配' : 'DSH Web 原样',
      autoText: state.settings.autoAdaptOnStart ? '开' : '关',
      stripText: state.settings.showStrip ? '显示' : '隐藏',
      onlyText: state.settings.onlyEnabled ? '只适配已启用' : '全部插件',
      selected: `${on}/${plugins.length}`,
      pickAll: state.settings.pick,
      lastSync: state.lastSyncAt ? state.lastSyncAt.replace('T', ' ').slice(0, 19) : '从未',
      errorLine,
      rows,
    }
  }

  function report() {
    const l = loader()
    const plugins = installedPlugins(l)
    const payload = {
      at: new Date().toISOString(),
      mode: state.mode,
      settings: state.settings,
      lastSyncAt: state.lastSyncAt,
      lastError: state.lastError,
      plugins: plugins.map((rec) => ({
        pkg: rec.pkg,
        version: rec.json.version ?? null,
        enabled: rec.enabled,
        picked: picked(rec.pkg),
        adapted: Boolean(state.adapted[rec.pkg]),
        slug: state.adapted[rec.pkg]?.slug ?? null,
      })),
      adaptedRoot: adaptRoot(),
    }
    return JSON.stringify(payload, null, 2)
  }

  function webSnapshot() {
    const l = loader()
    const plugins = installedPlugins(l)
    const live = new Set(liveAdapted().keys())
    return {
      mode: state.mode,
      settings: {
        autoAdaptOnStart: state.settings.autoAdaptOnStart,
        showStrip: state.settings.showStrip,
        onlyEnabled: state.settings.onlyEnabled,
      },
      lastSyncAt: state.lastSyncAt,
      lastError: state.lastError,
      plugins: plugins.map((rec) => ({
        pkg: rec.pkg,
        short: shortName(rec),
        version: rec.json.version ?? '0.0.0',
        enabled: rec.enabled,
        picked: picked(rec.pkg),
        adapted: Boolean(state.adapted[rec.pkg] && live.has(state.adapted[rec.pkg].slug)),
      })),
    }
  }

  async function webAction(op, pkg) {
    if (op === 'toggleMode') { await toggleMode(); return true }
    if (op === 'togglePlugin') {
      if (typeof pkg !== 'string') return false
      await toggleOne(pkg)
      return true
    }
    if (op === 'togglePick') {
      if (typeof pkg !== 'string') return false
      const next = !picked(pkg)
      await enqueue(async () => {
        state.settings.pick[pkg] = next
        save()
        if (state.mode === 'go') {
          if (next) {
            const rec = installedPlugins(loader()).find((r) => r.pkg === pkg)
            if (rec && wanted(rec)) await adaptOne(rec)
          } else {
            dropOne(pkg)
          }
        }
      })
      return true
    }
    if (op === 'toggleAuto') {
      await withState(() => {
        state.settings.autoAdaptOnStart = !state.settings.autoAdaptOnStart
        save()
      })
      return true
    }
    if (op === 'toggleStrip') {
      await withState(() => {
        state.settings.showStrip = !state.settings.showStrip
        save()
        mountStrip()
      })
      return true
    }
    if (op === 'toggleOnly') {
      await enqueue(async () => {
        state.settings.onlyEnabled = !state.settings.onlyEnabled
        save()
        if (state.mode === 'go') await syncGoInner()
      })
      return true
    }
    if (op === 'selectAll' || op === 'selectNone') {
      const value = op === 'selectAll'
      await enqueue(async () => {
        for (const rec of installedPlugins(loader())) state.settings.pick[rec.pkg] = value
        save()
        if (state.mode === 'go') await syncGoInner()
      })
      return true
    }
    if (op === 'reset') {
      await enqueue(async () => {
        const keep = state.settings.pick
        state.settings = { ...blankSettings(), pick: keep }
        for (const key of Object.keys(keep)) delete keep[key]
        save()
        mountStrip()
        if (state.mode === 'go') await syncGoInner()
      })
      return true
    }
    return false
  }

  const readBody = (req) => new Promise((resolve) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 8192) { resolve(undefined); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')) } catch { resolve(undefined) }
    })
    req.on('error', () => resolve(undefined))
  })

  const sendJson = (res, status, value) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(value))
  }

  ctx.inject(['webServer'], (sctx) => {
    const register = (route) => {
      try {
        sctx.effect(() => sctx.get('webServer').register(route), `dshgo-adapt: ${route.path}`)
      } catch (error) {
        ctx.logger?.warn?.('dshgo-adapt: cannot register %s: %s', route.path, error?.message ?? error)
      }
    }
    register({
      kind: 'exact',
      path: '/api/dshgo-adapt/state',
      handler: async (req, res) => {
        if (req.method !== 'GET') { sendJson(res, 405, { ok: false, error: 'method not allowed' }); return }
        try { sendJson(res, 200, { ok: true, state: webSnapshot() }) } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
        }
      },
    })
    register({
      kind: 'exact',
      path: '/api/dshgo-adapt/action',
      handler: async (req, res) => {
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method not allowed' }); return }
        const body = await readBody(req)
        if (!body || typeof body.op !== 'string') { sendJson(res, 400, { ok: false, error: 'bad request' }); return }
        try {
          const ok = await webAction(body.op, body.pkg)
          if (!ok) { sendJson(res, 400, { ok: false, error: 'unknown action' }); return }
          sendJson(res, 200, { ok: true, state: webSnapshot() })
        } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
        }
      },
    })
  })

  const pending = (label, run) => ({ pending: { label, timeoutMs: 25000 }, result: run })

  let stripDispose
  function mountStrip() {
    try { stripDispose?.() } catch {}
    stripDispose = undefined
    if (!state.settings.showStrip) return
    try {
      stripDispose = ctx.dshGo.strip('adapt-strip', (scope, emit, caps) => {
        const zh = !String(caps?.locale ?? '').startsWith('en')
        const tick = () => {
          try {
            const s = snapshot()
            emit({ text: zh ? `已适配 ${s.count}/${s.total}` : `Adapted ${s.count}/${s.total}`, icon: 'plugin', tone: state.mode === 'go' ? 'info' : 'muted' })
          } catch {}
        }
        tick()
        const timer = setInterval(tick, 15_000)
        timer.unref?.()
        return () => clearInterval(timer)
      })
    } catch (error) {
      ctx.logger?.warn?.('dshgo-adapt: strip unavailable: %s', error?.message ?? error)
    }
  }

  ctx.dshGo.on('adapt-open', () => ({ open: 'panel:adapt' }))
  ctx.dshGo.on('mode-switch', () => pending('正在切换模式', async () => {
    const next = await toggleMode()
    const label = next === 'go' ? '已切到 DSH-GO 适配' : '已切到 DSH Web 原样'
    return { toast: label, patch: snapshot() }
  }))

  ctx.dshGo.panel('adapt', {
    view: () => ({
      type: 'stack',
      title: '插件适配',
      children: [
        { type: 'callout', text: { $: 'data.headline' }, tone: 'info' },
        { type: 'keyValue', items: [
          ['当前模式', { $: 'data.mode' }],
          ['已适配', { $: 'data.count' }],
          ['可适配插件', { $: 'data.total' }],
        ] },
        { type: 'text', text: { $: 'data.hint' }, tone: 'muted' },
        { type: 'actions', items: [
          { label: '切换模式', action: 'toggleMode', icon: 'refresh', style: 'primary' },
          { label: '刷新', action: 'rescan', icon: 'refresh' },
          { label: '报告', action: 'report', icon: 'copy' },
          { label: '设置', action: 'settings', icon: 'settings' },
        ] },
        { type: 'list', items: { $: 'data.rows' } },
      ],
    }),
    data: (scope, emit) => {
      emit(snapshot())
      const timer = setInterval(() => emit(snapshot()), 5_000)
      timer.unref?.()
      return () => clearInterval(timer)
    },
    actions: {
      toggleMode: () => pending('正在切换模式', async () => {
        const next = await toggleMode()
        return { toast: next === 'go' ? '已切到 DSH-GO 适配' : '已切到 DSH Web 原样', patch: snapshot() }
      }),
      rescan: () => pending('正在刷新', async () => {
        if (state.mode === 'go') await syncGo()
        return { toast: '已刷新', patch: snapshot() }
      }),
      report: () => ({ copy: report(), toast: '诊断报告已复制' }),
      settings: () => ({ open: 'panel:settings' }),
      toggle: (scope, event) => pending('处理中', async () => {
        const pkg = event?.value?.pkg
        if (typeof pkg !== 'string') return { patch: snapshot() }
        const result = await toggleOne(pkg)
        const label = shortName(pkg)
        if (result === 'on') return { toast: `已适配 ${label}`, patch: snapshot() }
        if (result === 'off') return { toast: `已恢复 ${label}`, patch: snapshot() }
        if (result === 'missing') return { toast: '没有找到这个插件', patch: snapshot() }
        if (result === 'no-loader') return { toast: '加载器不可用', patch: snapshot() }
        return { toast: '适配失败，详见日志', patch: snapshot() }
      }),
    },
  })

  ctx.dshGo.panel('settings', {
    view: () => ({
      type: 'stack',
      title: '适配设置',
      children: [
        { type: 'keyValue', items: [
          ['当前模式', { $: 'data.mode' }],
          ['参与适配', { $: 'data.selected' }],
          ['启动时自动适配', { $: 'data.autoText' }],
          ['状态条', { $: 'data.stripText' }],
          ['范围', { $: 'data.onlyText' }],
          ['上次同步', { $: 'data.lastSync' }],
        ] },
        { type: 'text', text: { $: 'data.errorLine' }, tone: 'warn' },
        { type: 'actions', items: [
          { label: '自动适配', action: 'toggleAuto', icon: 'settings' },
          { label: '状态条', action: 'toggleStrip', icon: 'panel' },
          { label: '范围', action: 'toggleOnly', icon: 'list' },
        ] },
        { type: 'actions', items: [
          { label: '全部参与', action: 'selectAll', icon: 'check' },
          { label: '全部关闭', action: 'selectNone', icon: 'remove' },
          { label: '恢复默认', action: 'reset', icon: 'refresh' },
        ] },
        { type: 'list', items: { $: 'data.rows' } },
      ],
    }),
    data: (scope, emit) => {
      emit(settingsSnapshot())
      const timer = setInterval(() => emit(settingsSnapshot()), 5_000)
      timer.unref?.()
      return () => clearInterval(timer)
    },
    actions: {
      toggleAuto: () => withState(() => {
        state.settings.autoAdaptOnStart = !state.settings.autoAdaptOnStart
        save()
        return { toast: state.settings.autoAdaptOnStart ? '启动时自动适配：开' : '启动时自动适配：关', patch: settingsSnapshot() }
      }),
      toggleStrip: () => withState(() => {
        state.settings.showStrip = !state.settings.showStrip
        save()
        mountStrip()
        return { toast: state.settings.showStrip ? '状态条已显示' : '状态条已隐藏', patch: settingsSnapshot() }
      }),
      toggleOnly: () => pending('正在应用范围', async () => {
        await enqueue(async () => {
          state.settings.onlyEnabled = !state.settings.onlyEnabled
          save()
          if (state.mode === 'go') await syncGoInner()
        })
        return { toast: state.settings.onlyEnabled ? '范围：只适配已启用插件' : '范围：全部已安装插件', patch: settingsSnapshot() }
      }),
      togglePick: (scope, event) => pending('处理中', async () => {
        const pkg = event?.value?.pkg
        if (typeof pkg !== 'string') return { patch: settingsSnapshot() }
        const next = !picked(pkg)
        await enqueue(async () => {
          state.settings.pick[pkg] = next
          save()
          if (state.mode === 'go') {
            if (next) {
              const rec = installedPlugins(loader()).find((r) => r.pkg === pkg)
              if (rec && wanted(rec)) await adaptOne(rec)
            } else {
              dropOne(pkg)
            }
          }
        })
        return { toast: next ? `${shortName(pkg)} 已参与自适应` : `${shortName(pkg)} 不参与自适应`, patch: settingsSnapshot() }
      }),
      selectAll: () => pending('正在应用', async () => {
        await enqueue(async () => {
          for (const rec of installedPlugins(loader())) state.settings.pick[rec.pkg] = true
          save()
          if (state.mode === 'go') await syncGoInner()
        })
        return { toast: '全部插件已参与', patch: settingsSnapshot() }
      }),
      selectNone: () => pending('正在应用', async () => {
        await enqueue(async () => {
          for (const rec of installedPlugins(loader())) state.settings.pick[rec.pkg] = false
          save()
          if (state.mode === 'go') await syncGoInner()
        })
        return { toast: '已全部取消参与', patch: settingsSnapshot() }
      }),
      reset: () => pending('正在恢复默认', async () => {
        await enqueue(async () => {
          const pick = state.settings.pick
          state.settings = { ...blankSettings(), pick }
          for (const key of Object.keys(pick)) delete pick[key]
          save()
          mountStrip()
          if (state.mode === 'go') await syncGoInner()
        })
        return { toast: '已恢复默认设置', patch: settingsSnapshot() }
      }),
    },
  })

  mountStrip()

  ctx.on('dispose', () => {
    try { stripDispose?.() } catch {}
    try { for (const [, id] of liveAdapted()) dropEntry(id) } catch {}
  })

  cleanBuilds()
  dropLegacyLive()
  cleanLegacy()

  const startup = async () => {
    if (state.mode === 'go' && state.settings.autoAdaptOnStart) {
      try { await syncGo() } catch (error) { ctx.logger?.warn?.('dshgo-adapt: startup sync failed: %s', error?.message ?? error) }
      return
    }
    if (state.mode === 'web') {
      try { dropAll() } catch (error) { ctx.logger?.warn?.('dshgo-adapt: startup cleanup failed: %s', error?.message ?? error) }
    }
  }
  startup().catch(() => {})
}
