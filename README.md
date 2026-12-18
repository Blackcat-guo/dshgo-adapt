# dshgo-adapt

让已安装的 DSH 插件自动适配成 DSH-GO 手机 App 的原生插件。

装到 DSH 后，它会把当前 profile 里的第三方 DSH 插件逐个生成本机原生入口（插件页、图标、工具/命令/技能信息），并在 DSH-GO 与 DSH Web 之间一键切换：切到 DSH-GO 时挂上这些入口，切回 DSH Web 时全部撤掉，恢复原样。

## 安装

```bash
dsh plugin --profile web add git+https://github.com/Blackcat-guo/dshgo-adapt.git
```

需要 DSH `0.3.x`，以及支持原生插件的 DSH-GO App。

## 用法

- 输入框上方胶囊「插件适配」打开适配面板，「切换模式」一键在 DSH-GO 适配与 DSH Web 原样之间切换。
- 胶囊「切换模式」不打开面板也能直接切。
- 适配面板列出所有已安装插件：点一行单独适配或恢复；可刷新、复制诊断报告、进入设置。
- 「适配设置」面板：逐插件选择是否参与自适应、全部参与 / 全部关闭 / 恢复默认、启动时自动适配、状态条开关、适配范围（只适配已启用插件 / 全部已安装）。

## 工作方式

- 只为 profile 里真实安装的第三方插件生成包装（跳过 `@deepseek-ai/*` 和自身），已适配过的插件不会被重复包装。
- 包装包生成在 `~/.dsh/storages/dsh-go-adapt/packages/`，通过 Cordis loader 以 `file:` URL 在运行时加载，DSH-GO 重启后自动重新挂载。
- 适配器插件本身是普通的 DSH 插件，包装包不写进 profile，也不改动 DSH 插件自身的文件。
- 状态保存在 `~/.dsh/storages/dsh-go-adapt/state.json`。

## 稳定性

- 包装包先写到临时目录，写完再整体改名，并生成元数据文件；中途被杀最多留下临时目录，下次启动清掉。
- 包装包放在插件扫描目录之外，DSH-GO 启动时不会加载到半成品或 DSH Web 模式下的残留包。
- 所有开关与切换串行执行，连点或超时重试不会并发改写状态。
- 启动时自动对账：清理临时目录与旧位置残留、按保存的模式补齐或撤掉入口、状态文件损坏时备份重建。
- 状态只把真正在运行中的入口算作「已适配」，不会虚报。

## 目录

```
package.json          插件清单（dsh / dshGo 贡献点）
cordis.patch.yml      Cordis 挂载
lib/index.js          扫描、生成、切换、设置面板
assets/wrapper.js     生成的包装包模板
```

## 许可

个人项目，未附带开源许可证；如需转载或复用请先联系作者。
