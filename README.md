# CF-Workers-SUB

在 Cloudflare Workers 或 Pages 上管理多个上游订阅和自建节点。你可以把全部来源同步到自己的设备，同时为访客提供一条只包含指定来源的链接。修改授权后，访客继续使用原链接更新即可。

由 [JamesAlaHZS](https://github.com/JamesAlaHZS) 独立维护。分享故障截图前，请隐去管理路径、订阅令牌和节点凭据。

![个人订阅与访客订阅的管理页面，使用演示数据](./sub.png)

## 个人与访客

| 能力 | 个人 | 访客 |
| --- | --- | --- |
| 获取订阅 | 全部来源 | 仅管理员勾选的来源 |
| 新增或替换来源 | 自动纳入 | 默认关闭 |
| 管理来源、检测上游 | 支持 | 不开放 |
| v2rayN 分流规则 | 编辑、导出 | 只读 |

1. 打开 **节点来源**，每行粘贴一条上游订阅或节点分享链接，点击 **保存**。
2. 点击 **检测已保存来源**，按行查看节点数量、HTTP 错误或连接失败提示。
3. 在 **访客可用来源** 勾选允许分享的项目，点击 **保存访客权限**。首次部署默认不开放任何来源。调整顺序不改变授权。
4. 在 **订阅链接** 中分别复制个人链接和访客链接。各设备只需导入对应的一条链接，客户端刷新时会重新获取上游。

> [!IMPORTANT]
> 个人链接包含管理口令，请勿转发。访客权限在拉取上游前生效。取消授权会影响后续更新，已下载的节点凭据仍可能有效。如需立即撤销访问，请在对应上游更换凭据。

## 客户端与格式

| 入口 | 适用场景 |
| --- | --- |
| 自适应 | 根据客户端 User-Agent 选择格式 |
| Base64 | v2rayN 等使用分享链接的客户端 |
| Clash | 原生生成 Mihomo YAML |
| sing-box | 原生生成 JSON，可追加 `&sb-version=1.15` 指定兼容版本 |
| Surge、Loon、Quantumult X | 通过外部转换后端生成 |

管理页支持编辑 v2rayN 分流规则和导出只读配置。原生转换保留目标格式支持的协议与连接参数，转换限制可查看响应头 `X-Subscription-Skipped` 和 `X-Subscription-Warnings`。

> [!CAUTION]
> 外部转换后端会收到临时订阅地址，部分情况下也会收到上游地址。请使用可信后端。Base64、Mihomo 和 sing-box 在 Worker 内处理。

## 部署

1. **Cloudflare Pages** 连接本仓库的副本，选择 `main` 分支，无需构建，输出目录指向仓库根目录。也可以将 [`_worker.js`](./_worker.js) 作为 ES 模块部署到 Workers。
2. 创建 Workers KV 命名空间，将其绑定为 `KV`。管理页面和访客授权依赖此绑定。
3. 设置独立的随机密钥 `TOKEN` 和 `GUEST`。两者必须不同。不要使用默认管理口令或将密钥提交到 Git。
4. 重新部署，用浏览器访问 `https://你的域名/你的管理口令`，按上面的步骤添加来源并配置权限。

| 设置 | 用途 |
| --- | --- |
| `TOKEN` | 管理入口和个人订阅口令 |
| `GUESTTOKEN` 或 `GUEST` | 访客口令，前者优先 |
| `SUBNAME`、`SUBUPTIME` | 订阅名称、建议更新间隔（小时） |
| `LINK`、`LINKSUB` | 未绑定 KV 时的个人来源列表 |
| `SUBAPI`、`SUBCONFIG` | 外部转换后端与转换配置 |
| `TGTOKEN`、`TGID`、`TG` | 可选通知设置，启用前请确认接收方可信 |

## 排查缺少节点

先在管理页检测上游。单个上游失败时，其余来源仍能返回，Base64 响应头 `X-Subscription-Failed-Sources` 显示失败数量。更换链接后请重新勾选访客授权。

[Cloudflare 全局 fetch](https://developers.cloudflare.com/workers/runtime-apis/fetch/#outbound-fetch-ip-protections) 直接请求 IP 时可能返回 403 / 1003。对已配置的公网 IPv4 HTTPS 来源，路径为 `/api/v1/client/subscribe` 且端口为 443 或 5000 时，Worker 使用 [TLS 套接字](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/)。证书需覆盖该 IP，响应须为未压缩的 HTTP 200，使用明确长度或分块编码，含响应头最多 2 MiB，不跟随重定向。

## 开发与许可

使用 Node.js 20 和安装了 requests 的 Python 3 运行测试。

~~~sh
node --test tests/routing.test.mjs tests/subscription-conversion.test.mjs
python tests/test_sync_vmess.py
~~~

本仓库在既有开源代码基础上独立开发，遵循 [Apache License 2.0](./LICENSE)。修改历史见[提交记录](https://github.com/JamesAlaHZS/CF-Workers-SUB/commits/main/)。
