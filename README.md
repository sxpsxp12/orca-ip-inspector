# IP 检测 · Orca 桌面插件

适用于 Orca 1.4.321 及以上的本地桌面工作区。解压压缩包到固定位置，在 Orca 设置 → 插件 → 开发目录中添加包含 orca-plugin.json 的文件夹，按提示审核并启用。也可在该目录使用 Orca CLI 执行 `orca plugin dev load . --json`，核对授权提示后按返回命令加载。安装包已含构建产物，无需编译。点击底部状态栏的「IP 检测」打开，点击「重新检测」才会开始检测。

- macOS 市场版使用默认浏览器。macOS 14 及以上的 Apple 芯片或 Intel 设备可在本地开发目录[编译原生浮窗](native/README.md)，原生启动失败时自动使用浏览器。
- Windows 10/11 优先通过 Edge 或 Chrome 打开独立窗口，其他情况使用系统默认浏览器。使用系统 curl.exe、用户静态代理和代理环境变量。
- Linux 图形桌面优先使用 Chrome、Chromium 或 Edge，其他浏览器使用 xdg-open。使用代理环境变量。缺少 curl 时直连检测使用内置 fetch，静态代理检测需要 curl。Linux 无图形桌面时无法打开浮窗。
- 浏览器窗口使用本机 127.0.0.1 随机端口，只在点击后启动。页面关闭或再次点击底栏后会停止服务，连接失效时从底栏重新打开。浏览器窗口按系统规则定位，点击外部时可能保留。浏览器窗口使用 Orca 配置的 Ayu 或兼容主题，并跟随应用明暗模式。需要运行时 SQLite 支持。缺失时浮窗仍可正常使用，配色跟随系统。每台设备独立保存历史。
- 本机开发目录内的源码或二进制变更会由 Orca 自动加载。仅在可信目录启用。插件要求 trusted-worker 和 storage:own。

## 权限与数据

- 浮窗跟随 Orca 的浅色、深色或系统模式。当前 worker 接口只提供外观版本号，插件通过 SQLite 只读查询活动配置中的 theme、pluginAppThemeLight、pluginAppThemeDark，并从已安装的主题包读取界面颜色。配置文件变化时和打开浮窗时异步检查。首次读取失败时跟随操作系统，缺失颜色采用对应明暗模式的 Ayu 默认值。

- trusted-worker 以当前用户权限运行，调用系统命令读取代理配置并执行 HTTPS 请求。storage:own 保存最近一次完整报告、最近 20 条摘要及遮罩偏好。默认遮罩只影响显示，地址在本机按原值保存。历史对比中可确认清空。
- 打开只读取本地状态。点击检测后，IPIP、B 站、Cloudflare、IPinfo、ipify 和 edns.ip-api.com 会接收网络请求。国内探测及 IPv6 对照请求不指定应用代理，因此可能暴露直连出口。ipapi.is、IPinfo、proxycheck.io、Scamalytics 会收到待查询出口地址。风险库返回 429 时在当前 worker 内冷却一分钟。
- 同时访问 Google、YouTube、GitHub、Cloudflare、Antigravity、OpenAI、Anthropic、xAI、腾讯、阿里、B 站和 Kimi 的公开端点。点击单个服务只重测该服务，更新当前报告及对应摘要。未使用账号、Cookie 或 API 密钥。401 表示端点要求认证，403 只说明本次请求被拒。服务重测不会刷新公网 IP，切换网络后应完整重测。
- 探测优先使用系统 curl。缺少 curl 时，直连请求使用运行时 fetch，静态代理请求需要 curl。macOS 读取系统代理，Windows 读取环境变量或当前用户的静态代理，Linux 读取代理环境变量。未解析 PAC、代理例外规则、认证代理或 Orca 私有代理配置。默认路由仍可能受到 TUN 影响。分流、住宅属性、DNS 地区与 IPv6 绕行均为推测。DNS 只走 HTTPS，接口不可用或地区无法识别时不判定泄漏。

## 评分

独立规则，至少两个返回风险字段的来源且获取出口 IP 才显示分数。仅归属信息不参与计数。起始 100 分，最低 0 分。机房扣 15，代理或 VPN 扣 18，Tor、滥用或风险分达到 75 扣 35。Google 地区偏移扣 7，验证扣 8，DNS 地区不同扣 8，IPv6 可能绕行扣 12。出口响应超过 300 ms 扣 5，三次 Cloudflare 同出口有效样本耗时极差超过 100 ms 扣 4，海外服务超时扣 5。85 分及以上为良好，65 至 84 为一般。第三方接口及页面格式变化可能造成缺项。

