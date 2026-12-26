# ⚙ 自建汇聚订阅 CF-Workers-SUB

![自建汇聚订阅 CF-Workers-SUB](./sub.png)

这是一个将多个节点和订阅合并为单一链接的工具，支持自动适配与自定义分流，简化了订阅管理。

> [!CAUTION]
> Surge、Loon 和 Quantumult X 使用在线转换后端。后端会收到临时订阅地址，及需要交给后端转换的上游地址。

## 🛠 功能特点
1. **节点链接自动转换成base64订阅链接：** 这是最基础的功能，可以将您的节点自动转换为base64格式的订阅链接；
2. **将多个base64订阅汇聚成一个订阅链接：** 可以将多个订阅（例如不同的机场）合并成一个订阅，只需使用一个订阅地址即可获取所有节点；
3. **自动适配订阅格式：** Cloudflare 原生生成 Mihomo YAML 和 sing-box JSON，其他格式可使用[订阅转换](https://sub.cmliussss.com/)后端。
4. **专属代理分流规则：** 自定义分流规则，实现个性化的分流模式；
5. **更多功能等待发掘...**

### 格式与兼容性

在已有的订阅地址上追加对应参数。Mihomo 和 sing-box 配置包含一个节点选择组，规则默认走该组。

| 参数 | 输出 |
| --- | --- |
| `base64` | 原始节点链接，适合 v2rayN |
| `clash` | Mihomo YAML，支持 VLESS/REALITY/ECH、Hysteria2、TUIC、AnyTLS 和 Shadowsocks 等 |
| `sb` 或 `singbox` | sing-box JSON，兼容 1.14，保留该版本能表达的连接参数 |
| `sb&sb-version=1.15` | sing-box JSON，保留 Hysteria2 整证书 SHA-256 固定值，需 1.15 或更新内核 |

部分节点无法安全转换时，响应头 `X-Subscription-Skipped` 和 `X-Subscription-Warnings` 会标明数量和原因。没有可转换节点时返回 JSON 错误和非 200 状态。只提供原生配置、没有分享链接的上游会在响应头提示。Mihomo 和 sing-box 直接转换上游分享链接，一次请求只拉取一轮上游。

## 🎬 视频教程
- **[自建订阅！CF-Workers-SUB 教你如何将多节点多订阅汇聚合并为一个订阅！](https://youtu.be/w6rRY4FDd58)**

## 🤝 社区支持
- Telegram 交流群: [@CMLiussss](https://t.me/CMLiussss)
- 感谢 [Alice Networks](https://alicenetworks.net/) 提供的云服务器维持 [CM订阅转换服务](https://sub.cmliussss.com/)

## 📦 Pages 部署方法

<details>
<summary><code><strong>「 Pages GitHub 部署文字教程 」</strong></code></summary>

### 1. 部署 Cloudflare Pages：
   - 在 Github 上先 Fork 本项目，并点上 Star !!!
   - 在 Cloudflare Pages 控制台中选择 `连接到 Git`后，选中 `CF-Workers-SUB`项目后点击 `开始设置`。

### 2. 给 Pages绑定 自定义域：
   - 在 Pages控制台的 `自定义域`选项卡，下方点击 `设置自定义域`。
   - 填入你的自定义次级域名，注意不要使用你的根域名，例如：
     您分配到的域名是 `fuck.cloudns.biz`，则添加自定义域填入 `sub.fuck.cloudns.biz`即可；
   - 按照 Cloudflare 的要求将返回你的域名DNS服务商，添加 该自定义域 `sub`的 CNAME记录 `CF-Workers-SUB.pages.dev` 后，点击 `激活域`即可。

### 3. 修改 快速订阅入口 ：

  例如您的pages项目域名为：`sub.fuck.cloudns.biz`；
   - 添加 `TOKEN` 变量，快速订阅访问入口，默认值为: `auto` ，获取订阅器默认节点订阅地址即 `/auto` ，例如 `https://sub.fuck.cloudns.biz/auto`

### 4. 添加你的节点和订阅链接：
   1. 绑定**变量名称**为`KV`的**KV命名空间**；
   2. 访问 `https://sub.fuck.cloudns.biz/auto`，添加你的自建节点链接和机场订阅链接，确保每行一个链接，例如：
      ```
      vless://b7a392e2-4ef0-4496-90bc-1c37bb234904@cf.090227.xyz:443?encryption=none&security=tls&sni=edgetunnel-2z2.pages.dev&fp=random&type=ws&host=edgetunnel-2z2.pages.dev&path=%2F%3Fed%3D2048#%E5%8A%A0%E5%85%A5%E6%88%91%E7%9A%84%E9%A2%91%E9%81%93t.me%2FCMLiussss%E8%A7%A3%E9%94%81%E6%9B%B4%E5%A4%9A%E4%BC%98%E9%80%89%E8%8A%82%E7%82%B9
      vmess://ew0KICAidiI6ICIyIiwNCiAgInBzIjogIuWKoOWFpeaIkeeahOmikemBk3QubWUvQ01MaXVzc3Nz6Kej6ZSB5pu05aSa5LyY6YCJ6IqC54K5PuiLseWbvSDlgKvmlabph5Hono3ln44iLA0KICAiYWRkIjogImNmLjA5MDIyNy54eXoiLA0KICAicG9ydCI6ICI4NDQzIiwNCiAgImlkIjogIjAzZmNjNjE4LWI5M2QtNjc5Ni02YWVkLThhMzhjOTc1ZDU4MSIsDQogICJhaWQiOiAiMCIsDQogICJzY3kiOiAiYXV0byIsDQogICJuZXQiOiAid3MiLA0KICAidHlwZSI6ICJub25lIiwNCiAgImhvc3QiOiAicHBmdjJ0bDl2ZW9qZC1tYWlsbGF6eS5wYWdlcy5kZXYiLA0KICAicGF0aCI6ICIvamFkZXIuZnVuOjQ0My9saW5rdndzIiwNCiAgInRscyI6ICJ0bHMiLA0KICAic25pIjogInBwZnYydGw5dmVvamQtbWFpbGxhenkucGFnZXMuZGV2IiwNCiAgImFscG4iOiAiIiwNCiAgImZwIjogIiINCn0=
      https://sub.xf.free.hr/auto
      https://hy2sub.pages.dev
      ```

</details>

## 🛠️ Workers 部署方法

<details>
<summary><code><strong>「 Workers 部署文字教程 」</strong></code></summary>

### 1. 部署 Cloudflare Worker：

   - 在 Cloudflare Worker 控制台中创建一个新的 Worker。
   - 将 [_worker.js](https://github.com/cmliu/CF-Workers-SUB/blob/main/_worker.js)  的内容粘贴到 Worker 编辑器中。


### 2. 修改 订阅入口 ：

  例如您的workers项目域名为：`sub.cmliussss.workers.dev`；
   - 通过修改 `mytoken` 赋值内容，达到修改你专属订阅的入口，避免订阅泄漏。
     ```
     let mytoken = 'auto';
     ```
     如上所示，你的订阅地址则如下：
     ```url
     https://sub.cmliussss.workers.dev/auto
     或
     https://sub.cmliussss.workers.dev/?token=auto
     ```


### 3. 添加你的节点或订阅链接：
   1. 绑定**变量名称**为`KV`的**KV命名空间**；
   2. 访问 `https://sub.cmliussss.workers.dev/auto`，添加你的自建节点链接和机场订阅链接，确保每行一个链接，例如：
      ```
      vless://b7a392e2-4ef0-4496-90bc-1c37bb234904@cf.090227.xyz:443?encryption=none&security=tls&sni=edgetunnel-2z2.pages.dev&fp=random&type=ws&host=edgetunnel-2z2.pages.dev&path=%2F%3Fed%3D2048#%E5%8A%A0%E5%85%A5%E6%88%91%E7%9A%84%E9%A2%91%E9%81%93t.me%2FCMLiussss%E8%A7%A3%E9%94%81%E6%9B%B4%E5%A4%9A%E4%BC%98%E9%80%89%E8%8A%82%E7%82%B9
      vmess://ew0KICAidiI6ICIyIiwNCiAgInBzIjogIuWKoOWFpeaIkeeahOmikemBk3QubWUvQ01MaXVzc3Nz6Kej6ZSB5pu05aSa5LyY6YCJ6IqC54K5PuiLseWbvSDlgKvmlabph5Hono3ln44iLA0KICAiYWRkIjogImNmLjA5MDIyNy54eXoiLA0KICAicG9ydCI6ICI4NDQzIiwNCiAgImlkIjogIjAzZmNjNjE4LWI5M2QtNjc5Ni02YWVkLThhMzhjOTc1ZDU4MSIsDQogICJhaWQiOiAiMCIsDQogICJzY3kiOiAiYXV0byIsDQogICJuZXQiOiAid3MiLA0KICAidHlwZSI6ICJub25lIiwNCiAgImhvc3QiOiAicHBmdjJ0bDl2ZW9qZC1tYWlsbGF6eS5wYWdlcy5kZXYiLA0KICAicGF0aCI6ICIvamFkZXIuZnVuOjQ0My9saW5rdndzIiwNCiAgInRscyI6ICJ0bHMiLA0KICAic25pIjogInBwZnYydGw5dmVvamQtbWFpbGxhenkucGFnZXMuZGV2IiwNCiAgImFscG4iOiAiIiwNCiAgImZwIjogIiINCn0=
      https://sub.xf.free.hr/auto
      https://hy2sub.pages.dev
      ```

</details>

## 📋 变量说明
| 变量名 | 示例 | 必填 | 备注 | 
|-|-|-|-|
| TOKEN | `auto` | ✅ | 汇聚订阅的订阅配置路径地址，例如：`/auto` | 
| GUEST | `test` | ❌ | 汇聚订阅的访客订阅TOKEN，例如：`/sub?token=test` | 
| LINK | `vless://b7a39...`,`vmess://ew0K...`,`https://sub...` | ❌ | 可同时放入多个节点链接与多个订阅链接，链接之间用换行做间隔（添加**KV命名空间**后，变量将不会使用）|
| TGTOKEN | `6894123456:XXXXXXXXXX0qExVsBPUhHDAbXXXXXqWXgBA` | ❌ | 发送TG通知的机器人token | 
| TGID | `6946912345` | ❌ | 接收TG通知的账户数字ID | 
| SUBNAME | `CF-Workers-SUB` | ❌ | 订阅名称 |
| SUBAPI | `SUBAPI.cmliussss.net` | ❌ | clash、singbox等 订阅转换后端 | 
| SUBCONFIG | [https://raw.github.../ACL4SSR_Online_MultiCountry.ini](https://raw.githubusercontent.com/cmliu/ACL4SSR/main/Clash/config/ACL4SSR_Online_MultiCountry.ini) | ❌ | clash、singbox等 订阅转换配置文件 | 


## ⚠️ 注意事项
项目中，TGTOKEN和TGID在使用时需要先到Telegram注册并获取。其中，TGTOKEN是telegram bot的凭证，TGID是用来接收通知的telegram用户或者组的id。


## ⭐ Star 星星走起
[![Stargazers over time](https://starchart.cc/cmliu/CF-Workers-SUB.svg?variant=adaptive)](https://starchart.cc/cmliu/CF-Workers-SUB)


# 🙏 致谢
[Alice Networks LTD](https://alicenetworks.net/)，[mianayang](https://github.com/mianayang/myself/blob/main/cf-workers/sub/sub.js)、[ACL4SSR](https://github.com/ACL4SSR/ACL4SSR/tree/master/Clash/config)、[肥羊](https://sub.v1.mk/)

### 通过一个订阅地址同步域名和 IP 来源

在「节点来源」保存上游地址后，所有设备继续使用同一条聚合链接。点击「检测已保存来源」可按行查看节点数量和 HTTP 错误。每次更新都会重新读取上游，失败来源不影响其余结果，Base64 响应头 X-Subscription-Failed-Sources 表示失败数。

[Cloudflare 全局 fetch](https://developers.cloudflare.com/workers/runtime-apis/fetch/#outbound-fetch-ip-protections)直接请求 IP 会返回 403 / 1003。对已配置的公网 IPv4 HTTPS 地址，路径为 /api/v1/client/subscribe 且端口为 443 或 5000 时，Worker 使用 [TLS 套接字](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/)请求订阅。证书需对该 IP 有效。仅接受未压缩、长度明确或使用分块编码的 HTTP 200 响应，含响应头最多 2 MiB，不跟随重定向。

如以前使用本机「更多地址」或手动快照，确认聚合成功后请移除相应重复项。下面两种方法仅供其他不兼容来源备用。

#### 可选的 v2rayN 本机合并

在「订阅分组设置」编辑现有分组，保留聚合订阅作为主地址，将服务商的 IP 订阅原链接填入「更多地址」，多个地址用英文逗号分隔。保持「订阅转换」为空，确保两路都返回节点链接或其 Base64 编码。保存后更新该分组。手动更新与定时更新都会由客户端分别下载并合并两路内容。[v2rayN 官方说明](https://github.com/2dust/v2rayN/wiki/Description-of-some-ui)

仅在确认客户端可直接下载后，移除管理页内之前手动同步的同一批节点，避免重复或保留旧节点。该配置仅对本机分组生效，其他设备也需要单独配置「更多地址」。上游令牌更换后同步修改该字段。

#### 需要聚合链接包含快照时手动同步

如果服务商只提供 IP，可用本机 Python 3 和 requests 同步单个 Base64 VMess 来源。以下 PowerShell 示例中的地址均需替换。管理地址包含密钥，请只在本机配置。前缀应唯一匹配已保存的一行，不需要填写令牌值。

~~~powershell
python -m pip install requests
$env:SUB_ADMIN_URL = 'https://sub.example.com/your-admin-path'
$env:SUB_SOURCE_PREFIX = 'https://192.0.2.1:5000/api/v1/client/subscribe?token='
python scripts/sync_vmess.py
python scripts/sync_vmess.py --apply
~~~

第一条脚本命令只核对数量，第二条将节点写入管理页并验证。同步期间请避免同时编辑。保留原始来源，因此该 IP 的请求仍会计入失败数。每次上游变化后需要重新执行同步，推送代码不会启动定时任务。

请保留本机 scripts/sync_vmess.hashes.json。脚本只替换该文件记录的节点，丢失文件后旧节点需手动清理。迁移已有工具时，把 SUB_SYNC_STATE 环境变量设为原 hashes.json 文件的绝对路径。每个来源使用独立状态文件，请勿提交私人配置。
