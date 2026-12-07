# Saki 多引擎宿主设计与实施计划

Saki 提供同一个对话入口。用户在会话中选用 Saki Core 或外部引擎，选中的引擎负责整轮规划、工具执行和回复。外部目录包括 OpenCode、Codex、Claude Code、Gemini、Copilot、Cursor、Qwen、DeepSeek Harness、Cline 等主流 CLI，也支持添加自定义 ACP 程序。

## 职责与接线

| 层 | 负责事项 |
| --- | --- |
| Saki 宿主 | 会话、消息和 Bot 身份，工作目录，引擎选择，任务状态、进度、审批入口和任务取消 |
| 引擎适配层 | 启动、握手、创建与恢复原生会话、发送一轮消息、把进度和结果映射为 Saki 事件、关闭进程 |
| 引擎 | 原生模型、登录与计费、指令、工具循环、原生上下文与压缩 |

消息提交从 `apps/desktop/src/main/index.ts` 进入 `tasks/send-message.ts`。主进程读取会话的引擎绑定。Saki Core 调用现有的 `runTask`，外部引擎由主进程直接启动。外部引擎的回复片段进入 `runtime/stream-fanout.ts`，最终消息仍由 `sendMessage` 写入会话。外部引擎原生完成状态与 Saki Core 的交付验证结果各自保留语义。

## 会话与权限契约

- Saki 会话和外部会话使用不同的 ID。初次建立外部会话后，在发送任务前保存原生会话 ID 和对应的规范化工作目录。随后从同一个目录恢复原生会话，只发送本轮输入。ACP 加载过程中重放的历史仅用于恢复，跳过本轮输出收集。
- 首版在新会话时选择引擎。既有会话默认走 Saki Core。后续允许显式创建跨引擎分支，按用户选择移交当前目标、摘要和待办。每个引擎的原生会话独立恢复。
- 主进程从已保存设置、环境覆盖和本机安装中解析外部启动命令。对话输入只允许选择有启动入口的引擎。用户消息走 ACP，启动参数采用结构化 argv。进程不继承 Saki 的模型和业务服务密钥。外部登录继续用 CLI 的原生机制。
- ACP 可转发外部引擎主动请求的审批。外部 CLI 已允许的原生工具由其配置和进程隔离负责。工作目录用于定位项目。首批接入验证收敛到明确配置的测试环境，审批请求先由客户端拒绝，逐笔批准接线通过后再扩展。
- Saki 的知识库、提醒、记忆等能力可以通过独立的 MCP 接口按任务授权。外部会话初版只有用户当前输入和其原生上下文。后续为人设、相关长期记忆和交接摘要定义显式共享范围。
- 启动失败、登录失效、会话恢复失败、超时、取消和进程退出必须可识别。收到可继续的原生会话 ID 后保留绑定。进程未知是否执行时，由用户决定是否续跑，避免自动重复产生副作用。

## 交付顺序

1. **主任务纵切片**。会话选引擎、原生引擎兼容、ACP 握手与完整轮次、回复流、会话绑定、重启后恢复、任务取消。用假 ACP 进程覆盖成功、回放隔离、拒绝审批、异常退出及取消。用 Windows 正常桌面环境完成真实 OpenCode 验收。
2. **验证第二个引擎**。同一套接口接 Codex ACP 适配器。分别验证登录、首轮、恢复、停止和权限提示。根据实测确定需要通过 Codex App Server 补充的能力。
3. **接入 Saki 能力**。将外部审批接入批准卡片，支持类型化的计划和工具进度，再按用途开放 MCP 能力和记忆共享。
4. **跨引擎协作**。支持显式分支与上下文交接，再把主任务内的临时委派接到相同的进程管理和审计接口。

## 本地启用与验收

在「设置 → 执行引擎」查看自动检测结果或点「重新检测」。Saki 查找 PATH、常见用户安装目录和已知的全局 npm 包。在 Windows 上，npm CLI 会解析到真实可执行文件或 Node 入口。工作区里的同名程序不会进入自动检测结果。

检测到有效启动文件后，新对话立即可以选择该引擎。只有 Codex、Claude Code 等主程序时，设置会提示需要安装的 ACP 适配器。扫描只读本机文件，实际连接在用户为该引擎发送消息时发生。可以选择文件覆盖自动检测，移除覆盖后恢复环境覆盖或自动检测。自定义引擎可填名称及每行一个启动参数，并在系统对话框确认实际启动文件和参数。

程序需要提供 ACP v1 stdio，或有兼容的适配器。续聊依赖引擎支持 `session/load` 或 `session/resume`，按运行时握手结果识别。

脚本启动时也可以从环境设置下列变量。值是由绝对可执行文件路径和参数组成的 JSON 数组。Windows 直接启动 `.exe`。JavaScript 适配器可以用 `node.exe` 作为第一个元素，适配器入口脚本作为第二个元素。应用中的配置优先。

```powershell
$env:SAKI_OPENCODE_ACP = @('C:\tools\opencode.exe', 'acp') | ConvertTo-Json -Compress
$env:SAKI_CODEX_ACP = @('C:\tools\codex-acp.exe') | ConvertTo-Json -Compress
pnpm --dir apps/desktop dev
```

用本机实际安装路径替换示例路径。CLI 使用自身已保存的登录信息。用已配置好原生权限的测试工作区启动 Saki，点击「新对话」，在输入框选择引擎。先发一条纯文本消息，不调用工具。再关闭并重开 Saki，从历史列表打开同一对话继续追问。最后启动一轮耗时任务并点「停止」，确认任务终态为取消，同时另一轮可以正常开始。

## 参考实现

- [ACP v1 会话](https://agentclientprotocol.com/protocol/v1/session-setup)
- [ACP v1 执行轮次](https://agentclientprotocol.com/protocol/v1/prompt-turn)
- [Zed 外部 Agent 与配置边界](https://zed.dev/docs/ai/external-agents#configuration-boundaries)
- [OpenCode ACP](https://opencode.ai/docs/cli/acp)
- [Codex ACP](https://github.com/agentclientprotocol/codex-acp)
- [ACPX 启动配置目录](https://github.com/openclaw/acpx/blob/main/docs/agents.md)
- [ACP Registry](https://github.com/agentclientprotocol/registry)
