import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const name = '__SLUG__'

function readPkg(dir) {
  try { return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) } catch { return undefined }
}

function httpsUrl(value) {
  if (typeof value !== 'string' || value === '') return undefined
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : undefined
  } catch { return undefined }
}

export function apply(ctx, config) {
  const info = config && typeof config === 'object' ? config : {}
  ctx.inject(['dshGo'], (ctx) => {
    const live = () => {
      try {
        const entries = [...(ctx.get('loader')?.entries?.() ?? [])]
        const hit = entries.find((e) => !e.disabled && e.fiber && e.options?.name === info.pkg)
        return hit ? true : undefined
      } catch { return undefined }
    }
    const build = () => {
      const pj = readPkg(info.dir) ?? {}
      const enabled = live() ?? info.enabled
      const tools = Array.isArray(info.detected?.tools) ? info.detected.tools : []
      const cmds = Array.isArray(info.detected?.commands) ? info.detected.commands : []
      const skills = Array.isArray(info.detected?.skills) ? info.detected.skills : []
      const lines = []
      if (tools.length) lines.push(`工具：${tools.join('、')}`)
      if (cmds.length) lines.push(`命令：${cmds.join('、')}`)
      if (skills.length) lines.push(`技能：${skills.join('、')}`)
      const version = pj.version ?? info.version ?? '0.0.0'
      const desc = pj.description ?? info.desc ?? ''
      const kind = info.kind ?? 'DSH 插件'
      const status = enabled ? '已启用' : '未启用'
      const home = httpsUrl(pj.homepage) ?? httpsUrl(pj.repository?.url?.replace(/^git\+/, '').replace(/\.git$/, ''))
      return {
        pkg: info.pkg,
        version,
        desc,
        kind,
        status,
        home: home ?? '',
        detected: lines.length ? lines.join('\n') : '未检测到可列出的工具、命令或技能。',
        copy: JSON.stringify({ pkg: info.pkg, version, kind, status, home: info.dir }, null, 2),
      }
    }
    ctx.dshGo.panel('about', {
      view: (scope, caps) => {
        const zh = !String(caps?.locale ?? '').startsWith('en')
        const actions = [
          { label: zh ? '刷新' : 'Refresh', action: 'refresh', icon: 'refresh' },
          { label: zh ? '复制信息' : 'Copy', action: 'copy', icon: 'copy' },
          { label: zh ? '插件管理' : 'Plugins', action: 'manage', icon: 'settings' },
        ]
        if (httpsUrl(readPkg(info.dir)?.homepage) || httpsUrl(readPkg(info.dir)?.repository?.url?.replace(/^git\+/, '').replace(/\.git$/, ''))) {
          actions.push({ label: zh ? '项目主页' : 'Homepage', action: 'home', icon: 'external' })
        }
        return {
          type: 'stack',
          title: zh ? '插件信息' : 'Plugin info',
          children: [
            { type: 'keyValue', items: [
              [zh ? '包名' : 'Package', { $: 'data.pkg' }],
              [zh ? '版本' : 'Version', { $: 'data.version' }],
              [zh ? '类型' : 'Kind', { $: 'data.kind' }],
              [zh ? '状态' : 'Status', { $: 'data.status' }],
            ] },
            { type: 'text', text: { $: 'data.desc' } },
            { type: 'callout', text: zh
              ? '这是该 DSH 插件在 DSH-GO 里的原生入口；完整网页界面仍在 DSH 网页版。'
              : 'This is the DSH-GO native entry for a DSH plugin; its full page UI stays in DSH Web.', tone: 'info' },
            { type: 'text', text: { $: 'data.detected' }, tone: 'muted' },
            { type: 'actions', items: actions },
          ],
        }
      },
      data: (scope, emit) => {
        emit(build())
        return () => {}
      },
      actions: {
        refresh: () => ({ refresh: true }),
        copy: (scope, event) => ({
          copy: build().copy,
          toast: String(event?.locale ?? '').startsWith('en') ? 'Copied' : '已复制',
        }),
        manage: () => ({ open: 'plugins' }),
        home: () => {
          const home = build().home
          return home ? { link: home } : { toast: '这个插件没有填主页' }
        },
      },
    })
  })
}
