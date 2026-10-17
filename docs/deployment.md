# IP 服务器部署

使用 Node.js 24、Nginx 和 systemd；无需 npm 安装或前端构建。仓库内的配置适用于没有其他站点占用 80 端口的 Ubuntu 服务器。已有站点时先调整 server 块，不能直接替换。

## 目录与权限

- `/opt/metropuzzle/releases/<版本>/`：只读发布代码，保留旧版本供回滚。
- `/opt/metropuzzle/current`：指向运行版本的软链接。
- `/opt/metropuzzle/runtime`：指向官方 Node.js 24 Linux 二进制目录，下载后核对 SHA256。
- `/etc/metropuzzle.env`：仅 root 可读，权限 `600`；由 systemd 传入 AI、携程及服务配置，禁止提交到 Git。
- `/var/lib/metropuzzle/metropuzzle.sqlite`：服务用户 `metropuzzle` 的持久数据，与发布目录分开。

发布只复制 `server.mjs`、`package.json`、`index.html`、`sw.js`、`src/`、`agent/`、`services/`、`public/`，以及可选的检查脚本、测试和部署模板。不复制开发机 `.local/`、私人会话、照片、密钥截图或整份工作目录。

环境文件除实际服务凭证外，需要设置：

```ini
HOST=127.0.0.1
PORT=4173
METROPUZZLE_DB_PATH=/var/lib/metropuzzle/metropuzzle.sqlite
```

## 启动与检查

1. 创建无登录权限的系统用户 `metropuzzle`，安装 Node.js 24 和 Nginx。
2. 上传发布包、设置 `current` 与 `runtime` 链接，将环境文件以权限 `600` 放入 `/etc/`。
3. 将 `deploy/metropuzzle.service` 复制到 `/etc/systemd/system/`；将 `deploy/nginx.conf` 复制到 `/etc/nginx/conf.d/metropuzzle.conf`。空白服务器可停用 Nginx 的默认欢迎页。
4. 执行以下命令，验证配置后启动：

```sh
systemctl daemon-reload
systemctl enable --now metropuzzle
nginx -t
systemctl enable nginx
systemctl reload nginx
curl --fail http://127.0.0.1/api/config
```

再从其他机器访问 `http://服务器IP/`，检查首页、开局、地图、地点照片、验答、生成阶段流和分享落地页。核对 `/.env`、`/.git/config`、`/.local/metropuzzle.sqlite` 均不可下载。若本机访问成功而公网连接超时，检查云安全组是否开放 TCP 80，不要关闭所有防火墙规则。

Nginx 对普通 API 限制每 IP 每秒 15 次，对 AI 生成限制每 IP 每分钟 2 次并允许短暂突发。AI 额度仍由模型服务商的预算控制；部署不自动创建预算或付费额度。服务以非 root 用户运行，故障自动重启、开机自启。

## 更新、回滚与备份

把经过测试的新版本上传到新的 release 目录，替换 `current` 链接后执行 `systemctl restart metropuzzle`，验证 `/api/config` 和实际开局。失败时将链接改回上一版并重启；数据库不会随代码回滚，涉及数据库迁移的更新需先验证兼容性。

查看状态：`systemctl status metropuzzle`；查看日志：`journalctl -u metropuzzle -n 100 --no-pager`。不要把环境文件或凭证写入诊断输出。

备份数据库应使用 SQLite 在线备份 API，或先停止服务，再同时复制数据库及仍存在的 WAL 文件，完成后启动。备份目录仅管理员可读。浏览器照片始终在原浏览器内，服务器数据库不含照片。

## HTTP 的边界

普通 HTTP IP 支持活动、匿名存档、路线、验答和 AI 生成。匿名 UUID 使用浏览器安全随机数，不依赖仅 HTTPS 可用的 `crypto.randomUUID()`。

Service Worker 离线页面缓存、系统剪贴板自动复制等安全上下文功能需要 HTTPS；HTTP 下分享链接直接展示供复制。首次打开公网 IP 会创建该域下的新匿名身份，不会自动带入 localhost 的私人进度。需要完整离线体验时绑定域名并配置 HTTPS。
