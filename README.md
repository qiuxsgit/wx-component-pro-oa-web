# WeChat Official Account · 公众号管理前端

`wx-component-pro-oa-web` 面向工作空间内的公众号（订阅号、服务号）运营人员，配合 `wx-component-pro-oa-server` 提供专属管理页面。

| 范围 | 页面与操作 |
| --- | --- |
| 内容管理 | 素材库、平台稿、微信草稿、图文编辑与预览、写作助手、发布记录 |
| 自定义菜单 | 菜单编排、预览、匹配测试与发布 |
| 自动回复 | 规则配置、排序、启停与匹配测试 |

## 目录结构

| 入口 | 职责 |
| --- | --- |
| [src/main.tsx](src/main.tsx)、[router.tsx](src/router.tsx)、[Workbench.tsx](src/Workbench.tsx)、[routes.ts](src/routes.ts) | React Router 嵌套路由、账号切换、工作台导航和登录恢复 |
| [src/pages/Operations.tsx](src/pages/Operations.tsx) | 按账号和权限加载运营页面 |
| [src/pages/officialContent/](src/pages/officialContent/)、[officialMenu/](src/pages/officialMenu/)、[AutoReply.tsx](src/pages/AutoReply.tsx) | 内容管理与编辑器、菜单和自动回复 |
| [src/pages/AccessKeys.tsx](src/pages/AccessKeys.tsx) 与 [Docs.tsx](src/pages/Docs.tsx) | 公众号开放接口密钥和接入文档 |
| [src/lib/api.ts](src/lib/api.ts) | 同源请求、会话处理和运营接口地址 |
| [docker/](docker/) | 独立站 Nginx 配置 |

## 账号与路由

登录、用户管理、工作空间、成员和微信账号管理统一由服务商提供。公众号页面沿用服务商会话凭证和当前工作空间的成员权限，不设独立注册、登录或用户管理页面。双向服务鉴权由后端负责，详见工作区 `docs/oa-integration.md`。

从微信工作台账号详情进入。公众号工作台提供账号切换、上述运营页面、开放接口访问密钥和接入文档。仅部署在独立 HTTPS 主机的根路径 `/`。独立站从服务商系统设置取得控制台地址，与控制台使用不同主机的 HttpOnly Cookie，通过一次性交接复用服务商会话。不要将会话凭证或一次性 AccessSecret 存入前端持久存储。

账号根路径 `/tenants/:tid/authorizers/:appid` 打开运营首页。侧栏的内容管理默认进入当前公众号的文章库。创作看板使用 `/content/drafts?view=board`，旧 `?view=topics` 自动转入看板。运营日历使用 `?view=calendar`，原有 `/tenants/:tid/workspace` 及子页链接保持可用。内容管理使用 `/content/drafts`、`/content/wechat-drafts`、`/content/materials`、`/content/records`、`/content/settings`。用 `/content/records?job=…` 定位发布任务。编辑器 `/editor` 使用 `draft_id` 或 `media_id` 恢复草稿，平台稿可附加 `article_id` 直达指定篇目。菜单和回复分别位于 `/menu`、`/auto-reply`。粉丝和数据分析分别位于 `/fans`、`/analytics`。旧内容地址显示 404。

业务接口使用同源 `/api/oa/v1`。客户端向草稿接口申请短期表单，直接上传到 GFS 或阿里云 OSS 后确认文件。跨域上传和项目原图读取不发送业务会话，部署时按工作台实际来源放行上传 POST、图片 GET 和预检。运营请求、素材文件、项目引用和点数查询均经账号下的 `/operations/tenants/:tid` 路由访问。草稿图片使用同源资产入口鉴权，浏览器跟随 302 直接读取文件，临时地址不写入稿件。项目图片引用与封面再裁剪优先使用详情或生成结果中的公网 OSS 直读地址，封面签名失效后重新鉴权取址一次。OSS 必须放行该工作台来源的 GET。写作助手需要代理支持 SSE 流式响应，上传需支持 multipart。会话过期后只恢复当前页面，写请求不重放。独立站只在当前标签页暂存用于恢复的栏目、发布任务或草稿标识。

## 本地开发

使用 Node 24 和 pnpm 运行检查。

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

`pnpm dev` 支持页面开发；会话和接口需要按照工作区[部署说明](https://gitee.com/qiuxsgit/wx-component-pro-workspace/blob/develop/docs/oa-deployment.md) 配置同源代理。开发约定见 [CLAUDE.md](CLAUDE.md)。

## 许可证

[AGPL-3.0-only](LICENSE)
