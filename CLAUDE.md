# 公众号管理前端开发规范

- 先读 [仓库职责](README.md)。在工作区内遵循父仓 AGENTS.md，先查 `docs/code-map/README.md` 和 `docs/code-map/oa.md`。日常开发使用 `develop`，发布基线为 `master`。未经明确同意不建分支或工作树。
- 沿用微信工作台的桌面布局与交互规范。表单和确认优先用居中弹窗，手动排序优先拖拽，表格首列为跨页连续的序号。错误信息保留在操作区域。
- 登录和用户管理完全依赖服务商。沿用服务商会话，失效时回到服务商登录。禁止在前端配置服务间 `accessKey`、`accessSecret` 或持有微信令牌。
- 按当前工作空间、AppID 和成员权限展示操作。切换账号时隔离草稿、素材和发布状态。服务端负责最终鉴权，BIGINT 主键按字符串处理。
- 写作助手只提交用户原话、操作标识和动态上下文。提示词由管理端配置，禁止在前端内置或拼接。
- Node 24 / pnpm；执行 `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build`。同一镜像兼容同源 `/oa/` 和独立域 `/`，返回工作台由 OA 后端读取系统设置，登录交接见工作区 `docs/oa-integration.md`。
