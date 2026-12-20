# WeChat Official Account · 公众号管理前端

`wx-component-pro-oa-web` 面向工作空间内的公众号（订阅号、服务号）运营人员，配合 `wx-component-pro-oa-server` 提供专属管理页面。

| 范围 | 计划承接的页面与操作 |
| --- | --- |
| 内容管理 | 素材库、平台稿、微信草稿、图文编辑与预览、写作助手、发布记录 |
| 自定义菜单 | 菜单编排、预览、匹配测试与发布 |
| 自动回复 | 规则配置、排序、启停与匹配测试 |

登录、用户管理、工作空间、成员和微信账号管理统一由服务商提供。公众号页面沿用服务商会话凭证和当前工作空间的成员权限，不设独立注册、登录或用户管理页面。双向服务鉴权由后端负责，详见工作区 `docs/oa-integration.md`。

首版从微信工作台账号详情进入，提供账号切换、开放接口访问密钥和接入文档。表中的历史运营页面仍在原微信工作台。同一份前端产物支持独立站根路径 `/` 和同源 `/oa/`。独立站从服务商系统设置取得控制台地址，与控制台使用不同主机的 HttpOnly Cookie，通过一次性交接复用服务商会话。不要将会话凭证或一次性 AccessSecret 存入前端持久存储。

Node 24 和 pnpm：

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

`pnpm dev` 支持页面开发；会话和接口需要按照工作区 `docs/oa-deployment.md` 配置同源代理。开发约定见 [CLAUDE.md](CLAUDE.md)。
