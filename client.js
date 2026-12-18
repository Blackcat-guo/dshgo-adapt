/* DSH 设置页的「插件适配」面板（苹果风格分组列表），与宿主 /api/dshgo-adapt/* 通信。 */
window.__ModuleLoader__.load({
  id: 'local-dshgo-adapt',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    var React = require('react')
    var h = React.createElement
    var useEffect = React.useEffect
    var useState = React.useState

    var CSS = [
      '.dga-root{--dga-bg:var(--dsw-alias-bg-base,#f2f2f7);--dga-card:var(--dsw-alias-bg-layer-1,#fff);--dga-text:var(--dsw-alias-label-primary,#1c1c1e);--dga-sub:var(--dsw-alias-label-secondary,rgba(60,60,67,.6));--dga-line:var(--dsw-alias-border-l1,rgba(60,60,67,.18));--dga-accent:var(--dsw-alias-brand-primary,#0071e3);--dga-fill:var(--dsw-alias-bg-layer-2,rgba(118,118,128,.12));--dga-green:#34c759;--dga-red:var(--dsw-alias-state-error-primary,#d70015);font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","SF Pro Display","PingFang SC","Hiragino Sans GB",system-ui,sans-serif;color:var(--dga-text);-webkit-font-smoothing:antialiased}',
      '.dga-root *{box-sizing:border-box}',
      '.dga-head{padding:4px 2px 14px}',
      '.dga-title{margin:0;font-size:22px;font-weight:700;letter-spacing:-.02em}',
      '.dga-desc{margin:6px 0 0;font-size:13px;line-height:1.5;color:var(--dga-sub)}',
      '.dga-group{margin:0 0 22px}',
      '.dga-group-label{margin:0 0 7px 14px;font-size:12px;font-weight:500;text-transform:uppercase;letter-spacing:.06em;color:var(--dga-sub)}',
      '.dga-card{background:var(--dga-card);border-radius:14px;overflow:hidden;box-shadow:0 .5px 0 var(--dga-line),0 0 0 .5px rgba(0,0,0,.03)}',
      '.dga-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 14px;min-height:52px;position:relative}',
      '.dga-row+.dga-row:before{content:"";position:absolute;left:14px;right:0;top:0;height:.5px;background:var(--dga-line)}',
      '.dga-row-main{min-width:0;flex:1}',
      '.dga-row-name{font-size:15px;font-weight:500;letter-spacing:-.01em}',
      '.dga-row-sub{margin-top:3px;font-size:12px;color:var(--dga-sub);word-break:break-all}',
      '.dga-row-actions{display:flex;align-items:center;gap:10px;flex-shrink:0}',
      '.dga-switch{position:relative;width:51px;height:31px;border-radius:31px;border:none;flex-shrink:0;cursor:pointer;transition:background .25s cubic-bezier(.4,0,.2,1);background:rgba(120,120,128,.32);padding:0}',
      '.dga-switch[aria-checked="true"]{background:var(--dga-green)}',
      '.dga-switch:disabled{opacity:.45;cursor:default}',
      '.dga-knob{position:absolute;top:2px;left:2px;width:27px;height:27px;border-radius:50%;background:#fff;box-shadow:0 3px 8px rgba(0,0,0,.15),0 1px 1px rgba(0,0,0,.16);transition:transform .25s cubic-bezier(.4,0,.2,1)}',
      '.dga-switch[aria-checked="true"] .dga-knob{transform:translateX(20px)}',
      '.dga-seg{display:flex;background:var(--dga-fill);border-radius:9px;padding:2px;gap:2px}',
      '.dga-seg button{flex:1;border:none;background:transparent;font:inherit;font-size:13px;font-weight:500;padding:7px 10px;border-radius:7px;color:var(--dga-sub);cursor:pointer;transition:background .2s,color .2s}',
      '.dga-seg button[aria-pressed="true"]{background:var(--dga-card);color:var(--dga-text);box-shadow:0 1px 3px rgba(0,0,0,.12)}',
      '.dga-seg button:disabled{cursor:default;opacity:.6}',
      '.dga-btn{border:none;font:inherit;font-size:15px;font-weight:600;padding:12px 16px;border-radius:12px;cursor:pointer;color:#fff;background:var(--dga-accent);transition:opacity .2s}',
      '.dga-btn:disabled{opacity:.5;cursor:default}',
      '.dga-btn--plain{background:var(--dga-fill);color:var(--dga-accent);font-weight:500;padding:8px 12px;font-size:13px}',
      '.dga-foot{display:flex;gap:10px;margin:0 0 22px}',
      '.dga-foot .dga-btn{flex:1}',
      '.dga-link{border:none;background:none;font:inherit;font-size:13px;color:var(--dga-accent);cursor:pointer;padding:0}',
      '.dga-link:disabled{opacity:.5;cursor:default}',
      '.dga-msg{margin:10px 4px 0;font-size:12px;color:var(--dga-red);line-height:1.45}',
      '.dga-empty{padding:18px 14px;font-size:13px;color:var(--dga-sub)}',
      '.dga-loading{padding:18px;font-size:14px;color:var(--dga-sub)}',
    ].join('\n')

    function call(path, options) {
      var opts = options || {}
      opts.credentials = 'same-origin'
      opts.headers = { 'Content-Type': 'application/json' }
      return fetch('/api/dshgo-adapt/' + path, opts).then(function (r) { return r.json() })
    }

    function Switch(props) {
      return h('button', {
        type: 'button', role: 'switch', 'aria-checked': props.checked ? 'true' : 'false',
        'aria-label': props.label, className: 'dga-switch', disabled: props.disabled,
        onClick: props.onChange,
      }, h('span', { className: 'dga-knob' }))
    }

    function Row(props) {
      return h('div', { className: 'dga-row' }, [
        h('div', { key: 'm', className: 'dga-row-main' }, [
          h('div', { key: 'n', className: 'dga-row-name' }, props.name),
          props.sub ? h('div', { key: 's', className: 'dga-row-sub' }, props.sub) : null,
        ]),
        h('div', { key: 'a', className: 'dga-row-actions' }, props.children),
      ])
    }

    function Group(props) {
      return h('section', { className: 'dga-group' }, [
        h('h3', { key: 'l', className: 'dga-group-label' }, props.label),
        h('div', { key: 'c', className: 'dga-card' }, props.children),
      ])
    }

    function SettingsSection(props) {
      var s = useState(null), state = s[0], setState = s[1]
      var b = useState(''), busy = b[0], setBusy = b[1]
      var m = useState(''), message = m[0], setMessage = m[1]

      function refresh() {
        return call('state').then(function (res) {
          if (res && res.ok) setState(res.state)
          else setMessage((res && res.error) || '读取失败')
        }).catch(function () { setMessage('连接不到 DSH') })
      }
      useEffect(function () {
        refresh()
        var timer = setInterval(refresh, 4000)
        return function () { clearInterval(timer) }
      }, [])

      function act(op, pkg) {
        if (busy) return
        setBusy(op + (pkg || ''))
        setMessage('')
        call('action', { method: 'POST', body: JSON.stringify({ op: op, pkg: pkg || null }) }).then(function (res) {
          if (res && res.ok) { if (res.state) setState(res.state) }
          else setMessage((res && res.error) || '操作失败')
        }).catch(function () { setMessage('操作失败') }).then(function () { setBusy('') })
      }

      if (!state) return h('div', { className: 'dga-root' }, h('div', { className: 'dga-loading' }, message || '正在读取适配状态…'))

      var go = state.mode === 'go'
      var adapted = state.plugins.filter(function (p) { return p.adapted }).length
      var pickedCount = state.plugins.filter(function (p) { return p.picked }).length
      var lastSync = state.lastSyncAt ? state.lastSyncAt.replace('T', ' ').slice(0, 19) + ' UTC' : '从未'

      return h('div', { className: 'dga-root' }, [
        h('header', { key: 'hd', className: 'dga-head' }, [
          h('h2', { key: 't', className: 'dga-title' }, '插件适配'),
          h('p', { key: 'd', className: 'dga-desc' },
            go ? adapted + ' 个 DSH 插件已接入 DSH-GO 原生入口，可随时切回 DSH Web 原样。'
               : '当前是 DSH Web 原样模式，运行时入口已全部移除，包装目录保留以便快速切回。'),
        ]),
        h(Group, { key: 'mode', label: '模式' }, [
          h(Row, { key: 'r1', name: '运行模式', sub: '切换后立即生效，不需要重启' },
            h('div', { className: 'dga-seg' }, [
              h('button', { key: 'go', type: 'button', 'aria-pressed': go ? 'true' : 'false', disabled: Boolean(busy), onClick: function () { if (!go) act('toggleMode') } }, 'DSH-GO'),
              h('button', { key: 'web', type: 'button', 'aria-pressed': !go ? 'true' : 'false', disabled: Boolean(busy), onClick: function () { if (go) act('toggleMode') } }, 'DSH Web'),
            ])),
          h(Row, { key: 'r2', name: '上次同步', sub: lastSync }),
        ]),
        h(Group, { key: 'beh', label: '行为' }, [
          h(Row, { key: 'a', name: '启动时自动适配', sub: '按当前模式自动补齐或撤掉入口' },
            h(Switch, { label: '启动时自动适配', checked: state.settings.autoAdaptOnStart, disabled: Boolean(busy), onChange: function () { act('toggleAuto') } })),
          h(Row, { key: 'b', name: '状态条', sub: 'DSH-GO 输入框上方的适配数量提示' },
            h(Switch, { label: '状态条', checked: state.settings.showStrip, disabled: Boolean(busy), onChange: function () { act('toggleStrip') } })),
          h(Row, { key: 'c', name: '只适配已启用插件', sub: '关闭后也会为已禁用插件生成入口' },
            h(Switch, { label: '只适配已启用插件', checked: state.settings.onlyEnabled, disabled: Boolean(busy), onChange: function () { act('toggleOnly') } })),
        ]),
        h('div', { key: 'bulk', className: 'dga-foot' }, [
          h('button', { key: 'all', type: 'button', className: 'dga-btn dga-btn--plain', disabled: Boolean(busy), onClick: function () { act('selectAll') } }, '全部参与'),
          h('button', { key: 'none', type: 'button', className: 'dga-btn dga-btn--plain', disabled: Boolean(busy), onClick: function () { act('selectNone') } }, '全部关闭'),
          h('button', { key: 'reset', type: 'button', className: 'dga-btn dga-btn--plain', disabled: Boolean(busy), onClick: function () { act('reset') } }, '恢复默认'),
        ]),
        h(Group, { key: 'list', label: '插件 · 参与 ' + pickedCount + '/' + state.plugins.length + ' · 已适配 ' + adapted },
          state.plugins.length === 0
            ? h('div', { key: 'e', className: 'dga-empty' }, '当前 profile 里没有可适配的第三方插件。')
            : state.plugins.map(function (p) {
              return h(Row, {
                key: p.pkg,
                name: p.short + (p.enabled ? '' : '（未启用）'),
                sub: p.pkg + ' · v' + p.version + (p.adapted ? ' · 已适配' : ' · 未适配'),
              }, [
                h('button', { key: 'tg', type: 'button', className: 'dga-link', disabled: Boolean(busy), onClick: function () { act('togglePlugin', p.pkg) } }, p.adapted ? '恢复' : '适配'),
                h(Switch, { key: 'sw', label: '参与自适应：' + p.short, checked: p.picked, disabled: Boolean(busy), onChange: function () { act('togglePick', p.pkg) } }),
              ])
            })),
        message ? h('div', { key: 'msg', className: 'dga-msg' }, message) : null,
      ])
    }

    function installStyle(ctx) {
      try {
        var el = document.createElement('style')
        el.setAttribute('data-dshgo-adapt', '')
        el.textContent = CSS
        document.head.appendChild(el)
        ctx.effect(function () { return function () { el.remove() } }, 'dshgo-adapt: settings styles')
      } catch (e) {}
    }

    exports.apply = function (ctx) {
      var slots = ctx.get('slots')
      if (!slots) return
      installStyle(ctx)
      var view = function () { return h(SettingsSection) }
      try {
        slots.inject('settings.section', function () {
          return slots.register({ name: 'settings.section', id: 'dshgo-adapt', order: 35, label: '插件适配' }, view)
        })
      } catch (e) {}
      try {
        slots.inject('plugins.bundle.config', function () {
          return slots.register({ name: 'plugins.bundle.config', key: 'local-dshgo-adapt' }, view)
        })
      } catch (e) {}
      try {
        slots.inject('plugins.row.config', function () {
          return slots.register({ name: 'plugins.row.config', key: 'local-dshgo-adapt#local-dshgo-adapt' }, view)
        })
      } catch (e) {}
    }
    exports.inject = ['slots']
    return module.exports
  },
})
