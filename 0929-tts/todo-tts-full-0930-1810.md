# TTS 项目全量开发日志（单一事实源）

> 文件名时间戳：0930-1645（GMT+8，任务完成时刻）
> 本文档合并并取代以下已删除的历史文档：`For_Agents/Todos/260523-indextts-todo.md`、`For_Agents/Todos/260523-tts-voice-lab-readme.md`、`For_Agents/Todos/260701-nicevoice-readme.md`
> 此后所有开发日志增量写入本文件（合并同类项，不另开新文档）。
> 最后更新：2026-09-30 16:45（GMT+8）

---

## 1. 一分钟读懂当前事态

- **生产环境**：`tts.lishuhang.com`（workers.dev: `tts.lishuhang.workers.dev`），Cloudflare Worker 服务名 `tts`。
- **线上实际版本**：v2.22.0（2026-09-30 16:32 GMT+8 部署，断句边界 + 规则系统 + 设置面板重构）。
- **v2.22 要点**：①引号转停顿（治"打造\"了不起的老祖宗\"→了 不起"拆词）；②分段保留换行边界+行尾补句号+句末半角空格（治换行丢弃后的随机断句；三重边界信号全部经真实生成+静音检测验证）；③读音替换规则系统（内置 7 条规则可视化可启停，用户规则支持文本/通配符/正则/GLM 语义四类）；④设置面板重构为 设置/历史/关于 三页签，README/更新日志内嵌"关于"页不再弹窗，历史并入"历史"页；⑤顶栏移除渠道切换按钮与历史按钮。v2.20.1 历史源文件已通过 CF API 取回存档；自 v2.20.2 起每次发版均归档脱敏副本至 `For_Agents/backups/`。
- **文件头注释陷阱**：线上源码头注释写的是 "v2.18"，changelog 缺失 v2.15~v2.18、v2.20、v2.20.1 条目，均系热更新时未同步维护所致，本次发版一并修正。
- **备用 worker**：`tts2`（tts2.lishuhang.com）为 v2.19.0 快照（2026-08-04），可视为 staging；`nicevoice` worker（v1.16.6，2026-06-24）是旧的多通道实验品，已停止迭代。
- **渠道现状**（2026-09-29 实测）：
  | 渠道 | 上游 | 状态 | 决定 |
  |---|---|---|---|
  | NiceVoice | api.turbovoice.online | ✅ 存活（返回合法业务错误） | 唯一保留 |
  | IndexTTS | kozzzq-indextts2api.hf.space | ❌ 已死亡（连接超时，HF Space 下线） | v2.21 移除 |
  | KikiVoice | kikivoice.ai | ⚠️ 403 + Geetest 积分制 | v2.21 移除 |
- **客户重大投诉**（宋宋，2026-09-23）：断句错误、重音错误、字幕半句残留、字幕间距过近。读音 bug 清单已用 Node 测试台架在 2.20.1 线上逻辑上**逐条复现**，根因定位完成（见 §6）。
- **版本路线**：v2.20.2（文档修正）→ v2.21.0（渠道清理 + NiceVoice 输入层修复）→ v2.21.1（当日热修：模板转义致前端正则全面失效 + README 双副本同步）。
- **v2.21.1 当日热修要点**：v2.21.0 构建把前端代码嵌入模板字面量时正则反斜杠未双写，浏览器端 16 处正则损坏（1 处致命语法错误致全部按钮失效，15 处静默失效含 2 颗"合法但危险"的运行时地雷）；以浏览器实际下发页面为基准重建，发版门禁新增"字节级回译比对 + 真实下发脚本回归"两道关；应用内 README（前端 base64 副本）从陈旧 v2.17 同步至当前。

---

## 2. 项目与架构（当前状态）

### 2.1 主力：TTS Voice Lab（tts worker）

单文件 Cloudflare Worker（ES Module），无构建步骤。前端 SPA 以模板字面量嵌在 `getHTML()` 内（**注意：前端代码里所有 `\` 必须双写 `\\`，这是本项目历史上最高频的 bug 来源**），后端代理 NiceVoice API。

- 域名：tts.lishuhang.com（Custom Domains 绑定 service `tts` production，重新上传脚本不受影响）
- 账户 ID：`ec44dddde866c789a9dd26f5d0cdb248`
- 部署方式：CF API `PUT /accounts/{acc}/workers/services/tts/environments/production/scripts`（multipart，`main_module=worker.js`），或 wrangler
- 核心链路：文本输入 → 说话人检测 → 分段（NiceVoice 150 字/段）→ 数字/符号预处理（正则 + 可选 GLM-4-Flash）→ 逐段 TTS（段间 16 秒限流等待，串行）→ Web Audio 解码拼接 → 峰值归一化/说话人 RMS 拉平 → BGM ducking 混音 → 片头片尾 → 输出 WAV + SRT + 剪映工程 ZIP
- Worker 代理端点（NiceVoice，v2.19 起）：`/clone/tts` 与 `/clone/getItemByTaskSn` **不签名**直转；`getUploadUrl / saveRefAudio2 / getSyncRefStatus` 保持 HMAC-SHA256 签名；`/api/nv-upload` 预签名 PUT 代理（Content-Type: audio/mpeg）；`/api/audio-proxy` 音频下载；`/api/glm/chat` GLM 代理（Key 不落前端）

### 2.2 旁支系统（历史，均已冻结）

- **tts2 worker（v2.19.0）**：主力 worker 的旧快照，占用了 tts2.lishuhang.com。建议后续与主力保持同版本或下线。
- **nicevoice worker（v1.16.6）**：2026-05~06 的多通道实验（NiceVoice/KikiVoice/本地 F5-TTS ONNX 浏览器推理）。LocalEngine 通道 Preprocess 阶段 tensor shape 问题始终未跑通，项目整体已被 TTS Voice Lab 取代，worker 仍在线但不再迭代。
- **indextts worker（v0.11）**：Kaggle GPU + cloudflared tunnel + HF 双后端的 IndexTTS-2 工具。因 Kaggle 依赖冲突（transformers 版本）v79 未确认跑通、HF ZeroGPU 配额问题、且 IndexTTS 公共 API 已死，整个路线冻结。其 KV（indextts-kaggle）、Kaggle notebook（lishuhang1/indextts2server，~v79）保留但不维护。

### 2.3 下游工作流：剪映工程（For_Agents/0-剪映工程agent提示词.txt，保留不删）

该 txt 是给剪映 agent 的操作提示词，非开发日志，故保留。要点：文案换行 = 字幕分行依据；TTS 用剪映 SAMI 引擎（娱乐扒妹II 音色）是**另一条独立产线**；本工具产出的 WAV/SRT/剪映 ZIP 直接进剪映草稿 `com.lveditor.draft`。**重要经验：声音克隆时不要在 TTS 侧变速（1.2x/1.3x），因为音源本身已是变速后的声音。**

---

## 3. 版本历史（合并去重后的完整时间线）

### 3.1 TTS Voice Lab 主线（tts worker）

#### v1.3（2026-05-19）
- 三面板布局（模型/声音/文本），9 模型集成：6 开源（Edge-TTS 323 语音、F5-TTS 克隆、IndexTTS-2 八维情感、Kokoro-82M、Orpheus 情感标记、SparkTTS）+ 3 闭源（OpenAI/ElevenLabs/MiniMax）
- 多 HF Token 轮换、播放互斥、历史记录、记忆功能、设置页自包含 README/Changelog
- 已知缺陷（当时记录，现已随多引擎一并移除）：SparkTTS gender 硬编码为 5、Blob URL 跨刷新失效、localStorage 容量风险（参考音频 base64 2-4MB 逼近 5MB 上限）、select onchange 多余 `=""`、停止生成不取消 Worker 端请求

#### v2.0（2026-05-23）— 重构
- 全面重构转向"克隆 TTS + 字幕 + 剪映导出"：kozzzq/indextts2api REST API、剪映 ZIP、SRT 字幕、音源管理、并发生成、历史 IndexedDB、docx 导入、配置导入导出

#### v2.1 ~ v2.7（2026-05-24 ~ 05-25）
- v2.1：NiceVoice 成为主引擎，双引擎切换，Worker 端 HMAC-SHA256 签名代理，克隆全流程（上传→训练→TTS），音源关联 referenceId
- v2.2：修复分段（短句不再各自成段）、分段逻辑重构、控制台日志
- v2.3：音色复用（保存音源关联 NV 服务器 referenceId + 有效性验证 + 自动重克隆）
- v2.4：文件名规范化 yyyymmdd-hhmmss、SRT 每行 ≤15 字、剪映字幕样式（思源黑体/白字黑边/10 号）
- v2.5：剪映字幕类型改 subtitle、stroke 对齐 pyJianYingDraft、字幕 y=-0.8
- v2.6：SRT 时间轴修复（字符数累加法取代位置追踪）、docx 文件名一致、ZIP 结构规范
- v2.7：SRT 时间轴根本性修复 + 剪映字幕同步

#### v2.8 ~ v2.13（2026-05-25 ~ 06-12）
- v2.8：JSZip 懒加载、去调试日志、DOM 缓存、HTTP 缓存头
- v2.9：KikiVoice 渠道（三模型、Geetest 代理验证保 IP 一致、积分监控、Log 控制台）
- v2.11：多人旁白模式（说话人标记检测、换行续接、台词量失衡警告、自定义说话人正则、多人 SRT/剪映字幕）
- v2.12：文本优先工作流（先文本再分配音源）、音源互斥、数字/符号预处理 v1、音源双引擎音色 ID、克隆自动重采样 24kHz/截 15s
- v2.13：GLM-4-Flash 智能预处理（关闭/回退/始终三模式 + 安全检查 + Worker 代理）、音色复用修复

#### v2.14（2026-06-17）— 输入管线大版本
- GLM 系统提示词可编辑；Before/After 双栏预览可手改；说话人交替校验 + 自动交替
- BGM 混音（双音量、5s 试听、sidechain ducking -6dB、配置导入导出）；片头片尾（淡入淡出/直接）；人声归一化（peak -3dB + RMS 拉平 + 女声轻压缩）；标题/Shownotes/Tags 自动生成；设置变更 toast
- 正则预处理回退规则（顿号/书名号/破折号/竖线→逗号）；README/changelog 提至文件头 `README_CONTENT`
- 实测：2 音色 2509 字早报文案 29 段 0 失败 6:35；ASR 抽检通过
- 修复：esbuild 反斜杠丢失、`</script>` 转义 `<\/script>`、模板字面量提前终止、metadataCard null

#### v2.15 ~ v2.17（changelog 曾缺失，本次补记）
- v2.17（2026-06-18 部署）：修复生成完成后分段编辑不可点击（`S.isGenerating=false` 后未重渲染 `renderSegmentTable()`）

#### v2.18（2026-06-18 后热更新）
- 修复 NV 克隆上传 Content-Type：audio/wav → audio/mpeg（匹配实际 MP3）
- 新增克隆后验证 `nvValidateClone`（用克隆音色发测试 TTS 确认可用，含 16s 限流重试）
- 克隆成功但 TTS 不可用时明确提示上游故障

#### v2.19（2026-07-24）
- **修复 NV TTS 始终 400 的根本原因：上游 /clone/tts 拒绝 HMAC 签名请求** → `/clone/tts`、`/clone/getItemByTaskSn` 改不签名直转，克隆管理端点保持签名
- 调查结论：上游存储 COS→R2 迁移，训练后端同步约 20s 延迟（COS 报错为瞬态）；上游网站自身 TTS 不签名；任务状态端点是 getItemByTaskSn（getTaskStatus 已 404）

#### v2.20（2026-08-04）
- 拖拽上传修复 `initUploadZoneDragDrop`（阻止浏览器默认导航，音频文件才能落进上传区）
- 分段编辑三连修：孤单元格防护（不再触发整表重渲染导致点击丢失）、静默提交 `commitSegmentEditSilent`、blur 用 requestAnimationFrame 避免竞态
- 说话人交替警告加"忽略"按钮（一次性 dismiss，生成时重置）
- 音源下拉允许改选（不再置禁用，改为显示"（被谁占用）"）

#### v2.20.1（2026-08-04 热更新，本次从生产取回）
- 仅版本号递进与少量修正，无独立功能记录（头注释与 changelog 均漏更）

#### v2.20.2（本次，2026-09-29）
- 与 v2.20.1 行为一致的**文档修正版**：头注释、内嵌 README、Changelog 全面对齐到真实状态；补记 v2.15~v2.20.1 缺失条目；JS 源文件首次归档备份

#### v2.21.0（本次，2026-09-29）
- 渠道清理：移除 IndexTTS（上游已死）与 KikiVoice（Geetest 积分制、弃用）前后端全部代码与入口，readme 无痕清理
- NiceVoice 四大问题输入层修复（详见 §6/§7）
- ⚠️ 事后发现：本版构建存在模板转义缺陷与 README 漏更新（前端副本），由 v2.21.1 当日热修

#### v2.21.1（本次，2026-09-29 当日热修）
- 修复模板字面量转义缺陷：v2.21.0 构建写入前端代码时正则反斜杠未双写，浏览器端 16 处正则损坏——`/+/g` 为非法正则致整个脚本解析失败（设置/历史/引擎切换/README 等全部按钮失效）；其余 15 处静默失效（数字数位/日期/万/亿/百分号/货币/手机号读音全灭），其中 `/|/g`（每字符插逗号）与 `/.{3,}/g`（任意 3+ 字替换为"等等"）损坏后仍合法，属运行时地雷
- 修复方式：以线上实际下发 HTML 为基准逐处还原正则 → 按"模板字面量内反斜杠双写"规则重新嵌入 → Node 按真实语义 cooked 模板与期望页面**逐字节比对一致** → 下发脚本 `node --check` 零错误 → 36 项回归跑在真实下发脚本全部通过（反向验证：同台架跑旧脚本正确崩溃于 `/+/g`）
- 应用内 README（前端 base64 副本）从陈旧的 v2.17 更新到当前版本，与 worker 顶部副本内容同步；补 v2.21.1 changelog 条目
- 发版门禁制度化：回归测试今后必须跑在"浏览器真实收到的 cooked 脚本"上（旧台架跑在未 cooked 文本上是本次漏测根因）

#### v2.22.0（本次，2026-09-30）
- **断句边界系统化修复**（两例新报错 → 举一反三为边界信号缺失问题）：
  - 引号拆词：中文引号“”被上游引擎静默忽略（probe 实测句中零停顿），边界消失致引号内词语被拆读；引号转逗号后停顿精确落在边界处（D1 probe 验证）
  - 换行丢弃：行合并直接拼接、换行信息丢失，无标点行粘连成整串；实测上游对裸连中文句号几乎零停顿响应（B2 probe）且模型自主断句位置随机（用户案例"周杰伦巨星。传奇"为 8 字块错位）
  - 修复：分段层保留换行（\n 直传，probe C2 验证上游响应）+ 行尾补/升级句号 + 句末标点后半角空格（probe C1 验证停顿落点精确）+ 连续标点清理；行边界同时纳入句子断点（无标点行不再粘连）
- **读音替换规则系统**：内置 7 条规则（引号/品牌词/数字/符号/冒号/标点清理/句末空格）设置面板可视化、可单独启停（ttsRuleFlags 持久化）；用户自定义规则支持 文本直替/通配符（* 到标点为止、? 单字）/正则/GLM 语义改写四类（ttsRules 持久化），GLM 规则注入系统提示词最高优先级，fallback 模式下有启用中的 GLM 规则时也会调用；附"试跑预处理"即时预览
- **设置面板重构**：设置/历史/关于 三页签（stabSettings/stabHistory/stabAbout）；README+changelog 内嵌"关于"页、historyModal/readmeModal 两个浮窗删除；设置项按 合成参数→音源→文本处理（规则/说话人/GLM）→音频后处理（BGM/人声/片尾）→历史与数据 重排
- **顶栏清理**：渠道切换按钮（单引擎残留）与历史按钮移除，仅留设置入口；engine-selector CSS 全部清除
- **顺带修复 v2.21 遗留缺陷**：splitTextForTTS 的 `if (!currentStart)` 0-falsy bug（第二句会覆盖段起点，行界重建后暴露）
- **验证**：v2.22 台架 73/73（含 v2.21 全部 36 项回归，跑在真实下发 cooked 脚本）；真实 TTS probe 三轮（A/B/C/D 系列，共 10 次生成）+ ASR 转写 + 静音检测停顿定位；发版门禁 52 个内联 onclick/onchange 处理器全部有定义（v2.21.0 类按钮全灭事故的专项回归）；无头浏览器实测点击：设置按钮/三页签切换/规则启停实时生效/试跑预览/控制台零错误
- 验证方法沉淀：真实生成 → ffmpeg silencedetect（停顿位置定位）→ z-ai ASR（读音转写）交叉验证，probe 脚本可复用（本地 scripts/tts_probe*.py、verify_v222.py）

### 3.2 nicevoice worker 线（v1.0 → v1.16.6，已冻结）

- v1.0（05-23）：NiceVoice 克隆 + 150 字自动分段（贪心打包，711 字→5 段）+ 16s 限流 + WAV 拼接
- v1.1（05-24）：分段算法改进
- v1.4~v1.6（05-25~26）：KikiVoice 渠道 + Geetest CF 验证传导机制（把人机验证从浏览器 IP 转移到 Worker IP，核心创新）；SoundTools/Fish Audio
- v1.7~v1.10（05-26~29）：Fish Audio 因 402 余额问题移除，定版 3-tab
- v1.11~v1.16.6（05-30~07-01）：F5-TTS ONNX 浏览器推理长征。**教训清单**（依然适用于本项目）：
  1. 模板字面量里嵌 JS，所有 `\` 必须写 `\\`（v1.12/v1.16.1 两次踩坑：`split('\n')` 变真实换行导致 SyntaxError）
  2. ORT Web 的 WebGPU 后端无法接收 float16 输入张量，只有 WASM 能
  3. protobuf 字节级替换会破坏结构（v1.16.3 教训）
  4. tensor shape/type 错误信息里的 `Expected` 就是模型要的答案
  5. LocalEngine 最终卡在 max_duration shape（v1.16.6 自动尝试 scalar/[1,1]/[1] × int64/int32），随项目冻结未解

### 3.3 indextts worker 线（v0.8 → v0.11，已冻结）

- v0.8（05-23 前）：m4a 转码、双重量计数、时区修复；HF 后端验证成功（157s 输出、97% ASR 覆盖）
- v0.9~v0.10：JSZip + docx 表格提取、SSE 解析修复
- v0.11：Token 多实例轮询（round-robin）、高级设置折叠、音源管理、README 模态、下载文件名格式、Kaggle gRPC SaveKernel（真触发执行，REST push 只存不跑）
- 冻结原因：Kaggle 预装 transformers>4.52.1 与 IndexTTS2 冲突（v65~v79 未根治）、HF ZeroGPU 把 CF 共享 IP 标记滥用、上游公共 API 最终下线（§1 实测超时）
- 遗产：KV `indextts-kaggle`、notebook `lishuhang1/indextts2server`、凭证均未写入仓库（按凭据政策保管）

---

## 4. 凭据与安全政策（不可 push 清单）

以下凭据**只存在于会话内存与 CF/本地环境，严禁进入 Git 仓库**（本仓库 0929-tts 及其历史均不应出现；`For_Agents/tts-voice-lab-v2.17.js` 历史提交中已含 NiceVoice HMAC Key，本次已在工作副本中脱敏为占位符，git 历史无法改写但请知悉）：

1. Cloudflare API Token（cfat_…）——本会话使用，用于 worker 取回/部署
2. GitHub Token（ghp_…）——本会话使用，用于 clone/push
3. **NiceVoice 签名密钥**：`const NV_HMAC_KEY = '9BSG…'(32 字符)` ——worker.js 内嵌、部署到 CF 属正常需要；**任何写入 GitHub 的副本必须脱敏**（占位符 `__NV_HMAC_KEY_REDACTED__`）。该 Key 是上游 App 内嵌密钥（逆向所得），非我们自有凭据，无法"轮换"，泄露面=上游自身 App。
4. GLM API Key：用户浏览器 localStorage，不经过仓库
5. 各类 HF/Kaggle Token：localStorage/会话，不进仓库

**Push 纪律**：不频繁 push 冲击服务器；按里程碑成批提交（本次计划：合并文档+备份 1 次，v2.21 收尾 1 次）。

---

## 5. 客户投诉与问题定位（2026-09-23 宋宋反馈）

### 5.1 原始反馈摘录

> - 好多地方的断句和跟下一句的衔接都好奇怪 / 这里也是断句很奇怪 / 还有好几处断了半句的
> - 从"的"开始半句在屏幕上 / 这里也是 最后一个道士 2胜者无双 / 这一部分配音断句完全错误
> - 这里跟上一句完全连着了 / 整个配音都非常糟糕
> - 断句基本都不行；其次是一些重音也错误，一句话说完都不知道重点在哪里
> - 另一部演员，这 5 个字还是贴的特别近

### 5.2 读音错误清单（用户实测）

| 文案 | 错误读法 | 期望 |
|---|---|---|
| 正值618大促 | 六百一十八大促 ❌ | 六一八大促（品牌词） |
| 24小时销量7000套 | 七零零零套 ❌ | 七千套 |
| 两天累计售出1.2万套 | 一。二万套 ❌ | 一点二万套/一万二 |
| 在1000元以下 | 一零零零元 ❌ | 一千元 |
| 官宣后2.2亿曝光 | 二，二亿 ❌ | 二点二亿 |
| 吴添豪、李柯以不火天理难容 | 吴添豪、李柯，以不火 ❌（顿号处乱停顿） | 停顿在顿号处 ✔ |

### 5.3 Node 测试台架复现结果（对线上 2.20.1 前端逻辑原样执行）

| 输入 | 2.20.1 输出 | 根因 |
|---|---|---|
| 24小时销量7000套 | 二十四小时销量**七零零零**套 | 规则7把**所有4位数字**走"逐字读"（本意只给年份用），规则3已单独处理"数字+年"，规则7属重复误伤 |
| 在1000元以下 | 在**一零零零**元以下 | 同上 |
| 这款手机卖4999元 | **四九九九**元 | 同上 |
| 正值618大促 | 六百一**十八**大促 | 无品牌词表；618 应读"六一八" |
| 两天累计售出1.2万套 | 一点二万套（现版正则已正确） | 用户样本出自旧版；但**编辑过的分段会绕过预处理**（`previewEdits` 直用），存在回归路径 |
| 官宣后2.2亿曝光 | 二点二亿（现版已正确） | 同上 |
| 吴添豪、李柯以… | 顿号→逗号已转换 | 转换正确；乱停顿属模型韵律，需靠后续标点策略缓解 |
| 多句拼接 | `很好。 我们要…` | **ASCII 空格拼接**（行合并与句合并两处 `' '`），中文 TTS 读出诡异顿挫 |
| 段间拼接 | 段与段零静音直拼 | "跟上一句完全连着了"的来源 |
| 冒号文案 | 行首 `xx：` 一律判为说话人 | 说话人检测正则 `^([^\s：:]{1,8})[：:]` 过宽，普通文案冒号被当多说话人 |

### 5.4 "作为 LLM 如何定位问题"的思路（本次实际执行链）

1. **不复原现场也能量化**：TTS 音质问题看似主观，但输入层 bug 客观可测 → 从生产环境取回 2.20.1 源码，把前端预处理函数原样放进 Node 台架，用用户给的真实案例逐条跑，**全部复现**，把"感受问题"变成"确定性 bug 清单"。
2. **公开经验检索**：业界做法（ElevenLabs/Azure/Supertonic 等）都是在**输入层做文本规范化（TN）**——数字/符号/货币/百分比转读法，标点驱动韵律短语切分；ChatTTS 用显式停顿 token，Fish/CosyVoice 用文本前端。共同点：**模型不动，治理输入**。这与"不能改远端模型、只能 input harness"的约束完全一致。
3. **断句半句/字幕残留**：对照 SRT 生成代码逐行审，定位到 `mapOriginalLinesToSegments` 跨段行映射 + 字符比例分配的固有误差；音频"连着了"定位到拼接零静音。
4. **闭环链路**：自带测试文案 → 台架断言 → 修复 → 台架回归 →（可选）GLM 预处理交叉验证 → 生产小样实测。无需人工听每一条，台架先拦住确定性错误，人耳只复核韵律。

---

## 6. v2.21 修复方案（输入层 harness，不动远端模型）

1. **数字读法重写**：4 位及以上数字一律走数位转换（1000→一千、7000→七千、4999→四千九百九十九）；"数字+年"保留逐字读；电话号保留逐字读；新增品牌词表（618→六一八、双11→双十一、双12→双十二等，可配置）
2. **拼接去空格**：分段合并时中文句子间不再插 ASCII 空格（行合并、句合并两处）
3. **段间静音**：拼接时插入可配置静音（默认 ~150ms），治"完全连着了"
4. **冒号治理**：
   - 说话人检测收紧：仅当**≥2 个不同前缀**命中才进多人模式；单一前缀视为普通文案（提示但不拦截）；纯数字/时间前缀（如 `12:30`）排除
   - 发送给 TTS 的文本中，非说话人场景的全角冒号转逗号（说话人标记在分段时已剥离，不受影响）
5. **编辑旁路修复**：手改分段（previewEdits）后仍执行数字/符号预处理（手改内容以用户输入优先，但读音转换层必须兜底）
6. **SRT 字幕**：跨段行按字符比例**切分文本**归属各段（治"从'的'开始半句在屏幕上"）；字幕最短时长 0.6s 下限（治"贴得特别近"）
7. GLM 默认系统提示词同步更新（新数字规则 + 冒号规则）

---

## 7. 增量工作日志

### 2026-09-29（GMT+8）

**会话 A（上午）**
1. 稀疏克隆 `lishuhang/clock` 的 `0929-tts`；通读 For_Agents/Todos 三份文档 + 剪映提示词
2. 经 CF API 从生产取回 `tts`（v2.20.1）、`tts2`（v2.19.0）、`nicevoice`（v1.16.6）三个 worker 源码，multipart 解包成功
3. diff 2.17 ↔ 2.20.1（182 行变更），重建 v2.18/v2.19/v2.20 changelog；确认文件头注释与 changelog 缺口
4. 构建前端提取管线（模板字面量反转义）+ Node 测试台架，**逐条复现**用户读音 bug；确认根因（见 §5.3）
5. 三渠道上游实测：NiceVoice 存活、IndexTTS 已死、KikiVoice 403；域名绑定确认为 Custom Domains（部署不影响）
6. 检索业界 TN/韵律实践（ElevenLabs、ChatTTS、CosyVoice、Supertonic 等），确认输入层治理路线
7. 生成本合并文档；准备 v2.20.2 发版

**会话 A（下午，续）**
8. **v2.20.2 发版**：基于生产取回的 2.20.1，仅修文档（头注释/内嵌 README/changelog 补记 v2.15~v2.20.1）；CF API multipart 上传（注意 curl 必须带 `filename=worker.js`，否则 main_module 校验失败 10021）；生产核实 VERSION=2.20.2
9. **v2.21 阶段 A（渠道移除，-54KB）**：删除 IndexTTS/KikiVoice 的后端路由（含 Geetest 代理）、前端卡片/设置组/引擎选择器、生成派发分支、约 20 个 JS 函数；音源数据结构中的 kkVoiceId 字段保留（兼容旧配置导入）
10. **v2.21 阶段 B（NiceVoice 输入层修复）**：
    - 数字预处理重写：数位读法（1000→一千/7000→七千/4999→四千九百九十九），年份/届级保留逐字读，电话逐字读
    - 品牌词表（上下文锚定）：618大促→六一八大促、双11→双十一、双12→双十二；"价格618元"不受影响
    - 分段合并去 ASCII 空格；拼接插入 150ms 段间静音（segGapMs 可配）
    - 冒号治理：isMetaSpeakerName 过滤（纯数字/时间/元信息词）；【】括号豁免；多人模式要求每个冒号称呼 ≥2 次行首出现（真实对话必交替）；TTS 文本中全角冒号→逗号
    - previewEdits 旁路修复（手改分段同样过读音预处理）
    - SRT：跨段行按标点切分归属各段 + 0.6s 最短字幕时长（rebalanceSrtDurations 从最长同段借时）
    - GLM 默认提示词同步更新；顺带删除 worker 作用域死代码 DEFAULT_GLM_PROMPT
11. **v2.21 阶段 C**：VERSION=2.21.0、头注释、README（单引擎说明/新预处理规则/渠道移除说明/用法）、changelog v2.21 条目
12. **验证**：worker 模块语法 ✓；前端提取语法 ✓；单元台架 **36/36 通过**（19 项读音用例含全部用户报告案例、4 项分段、9 项说话人检测、3 项字幕时长）；跨段行切分专项测试通过（全覆盖、标点处切分）
13. **v2.21 发版**：生产部署成功，线上核实 VERSION=2.21.0、页面标题 v2.21.0、HTML 中渠道痕迹 0 处、NV 代理正常（getSyncRefStatus 返回上游业务响应）、kiki 路由正确 404
14. **归档**：For_Agents/backups/ 新增 v2.20.1-recovered（生产取回）、v2.20.2、v2.21.0 三份源码备份；全部副本 NiceVoice HMAC Key 已脱敏为占位符（v2.17 旧文件一并脱敏；git 历史中的旧值无法改写，该 Key 为上游 App 内嵌密钥，非我方凭据）
15. 旧 Todo 文档（260523-indextts-todo / 260523-tts-voice-lab-readme / 260701-nicevoice-readme）已由本文档取代并删除；剪映提示词 txt 为操作模板非开发日志，移至 For_Agents/ 根目录保留

**会话 B（晚间，v2.21.1 当日热修）**
16. 用户报告：右上角设置不可点，F12 报 `Invalid regular expression: /+/g: Nothing to repeat` + `toggleSettings/openHistory/switchEngine is not defined`
17. 定位：`/+/g` 只是唯一语法报错点；全面排查发现 v2.21.0 模板字面量内 **16 处正则反斜杠被减半**（`\\d`→`\d`），cooked 下发后变 `/d/`、`/(d{4})s*年/g` 等——数字/日期/万/亿/百分号/货币/手机号读音全部静默失效；`/|/g` 与 `/.{3,}/g` 损坏后仍合法属运行时地雷；同时发现应用内 README（前端 b64 副本）仍是 v2.17 三引擎旧版——阶段 C 只更新了 worker 顶部无引用的死代码副本，工作日志记录与实际不符，本条更正
18. 漏测根因：旧台架把"模板字面量原始文本"当被测代码（其中 `\\d` 是合法正则），从未测过"浏览器实际收到的 cooked 输出"；36/36 通过系假阳性
19. 修复（scripts/build_v2211.py）：以浏览器实际收到的 HTML 为基准，修 16 处正则 + 还原 5 处 `${VERSION}` 占位符 + 重建 README 双副本 → 反斜杠双写重新嵌入 → Node eval cooked 模板与期望页面**逐字节一致** → node --check 零错误 → 36 项回归在 cooked 脚本 36/36 → 反向验证：同台架跑旧脚本正确崩溃于 `/+/g`
20. 发版 v2.21.1（19:19 GMT+8）：线上核实 VERSION=2.21.1、下发脚本零语法错误、16 处正则正确形态、按钮函数齐备、README 弹窗标题 v2.21.1、`/api/nv/getSyncRefStatus` 返回上游业务响应、`/api/nv/tts` 真实创建任务（返回 taskSn）、kiki 路由 404——全部通过
21. 归档 For_Agents/backups/tts-voice-lab-v2.21.1.js（NV HMAC Key 脱敏）；本文档更新并重命名时间戳为 0929-1930

### 2026-09-30（GMT+8）

**会话 C（v2.22：断句边界 + 规则系统 + 面板重构）**
22. 用户反馈 v2.21.1 数字修复生效，同时报两例新断句问题（引号拆词、换行句号错位），要求举一反三而非逐例修补
23. 台架复现：引号全程不处理直接喂给上游；换行在行合并时丢弃、无标点行粘连成整串——文本层根因确认
24. 建立听感验证链路：线上 worker 克隆测试音色（getUploadUrl→R2 上传→saveRefAudio2→getSyncRefStatus，refId 88d29728）→ 真实生成 probe 音频 → ffmpeg silencedetect 停顿定位 + z-ai ASR 转写交叉验证
25. 三轮 probe 实验：A/B 组确认现状（引号零边界、句号裸连几乎零停顿）；C 组筛选边界信号（换行直传/句号+空格有效，英文句点停顿偏碎）；D 组验证修复后停顿落点正确
26. 构建方式延续 v2.21.1 成功路径：以 canonical 页面（与线上 served 字节一致）为唯一编辑对象，最后统一反斜杠双写嵌入 + 字节级回译比对 + cooked 脚本语法门禁；新增 \${ 转义（escapeRegExp 正则内的 ${ 防插值）
27. 发版 v2.22.0（16:32 GMT+8）；发版门禁全绿（页面字节一致、52 处内联处理器全定义、关键函数齐全、tab 结构/旧浮窗删除/b64 README v2.22 均核验）；无头浏览器点击探测通过、控制台零错误
28. 归档脱敏副本 For_Agents/backups/tts-voice-lab-v2.22.0.js（密钥验证确认脱敏）；本日志更新并重命名为 0930-1645
29. 已知残留：上游模型对短句停顿执行仍有随机性（同形态文本 D2 连读 vs B3 有 0.9s 停顿）——input 侧三重信号已给足，模型侧行为不可控；顽固文案可用自定义规则兜底；测试音色 refId 88d29728 留存于上游（v222_test_voice，不影响用户音源）

### 经验教训（本次新增）

1. **热更新不留档是重大运维风险**：2.20.1 源码仅存于 CF 生产环境，靠 API 取回才恢复。今后每次部署必须归档 JS 到本仓库（脱敏副本）。
2. **curl 上传模块 worker**：`-F "worker.js=@file"` 的 module 名取自文件名字段，必须显式 `filename=worker.js` 与 metadata.main_module 一致，否则 10021。
3. **模板字面量转义**：在本文件内嵌前端代码时，文件级 `\\d` 才是浏览器里的 `/\d/`；Python 做补丁时匹配串也要用 raw string，否则 `\\n` 被折叠导致 assert 失败（本次两次踩到，均已快速定位）。
4. **冒号检测无法靠枚举标签词根治**：改为"对话频率"判别（≥2 次行首出现）后，泛化能力大幅提升。
5. **测试台架先行**：把用户主观投诉转成确定性断言（36 项），修复后有回归保障，此后任何输入层改动都可机器验证。
6. **（v2.21.1 新增）被测对象必须是浏览器真实收到的代码**：模板字面量 cooked 前后是两个世界（源码 `\\d` 合法，cooked 后变 `d`）。"提取出来能跑通"≠"线上能跑通"；发版门禁必须以 cooked 输出为准做字节级回译比对 + 在 cooked 脚本上跑回归（本轮 36/36 假阳性教训，旧台架测的是未 cooked 文本）。
7. **（v2.21.1 新增）同名变量多副本是腐化温床**：worker 顶部 README_CONTENT 与前端 base64 README_CONTENT 同名不同值，更新时极易只改其一（v2.21.0 即栽在此）；本次起两份副本由构建脚本同源生成、同步校验。
8. **（v2.21.1 新增）损坏后的正则可能仍然合法**：`/|/g`、`/.{3,}/g` 这类损坏不报错但会运行时大范围误替换，比直接报错的 `/+/g` 更危险；排查不能只找语法报错点，要对全部正则字面量做逐个审校。

9. **（v2.22 新增）听感问题可以客观化**：TTS 断句/停顿用"真实生成 + ffmpeg silencedetect（-35dB/0.12s 口径）+ ASR 转写"三件套量化，主观投诉变成可复现的实验数据；本次三轮 probe 的全部结论都有音频证据。
10. **（v2.22 新增）上游引擎对裸连中文标点几乎不产生停顿**：发文本前必须保证句末标点后有边界信号（空格或换行）；"文本正确"不等于"模型按文本断句"。
11. **（v2.22 新增）规则要可视化而不是埋在代码里**：内置规则全部进设置面板可启停后，个别文案的顽固读音问题用户可以自助调整（甚至用 GLM 语义规则），减少"报错→等发版"的循环。
12. **（v2.22 新增）canonical 单一编辑层构建法**：全部修改在"浏览器视角"的 canonical 页面完成，模板转义只在最后一步统一做（\ 双写 + \${ 转义），字节级回译比对兜底——v2.21.0 的转义事故从流程上不可能再发生。

（后续增量按时间续写；最近更新：2026-09-30 会话 C，生产版本 v2.22.0）

---

## v2.22.1（2026-09-30 17:55 GMT+8）—— 规则系统统一 + 界面细节修复（用户反馈驱动）

### 用户反馈 → 处置对照
| 反馈 | 处置 |
|---|---|
| 默认规则只能看到黄色省略号，看不到全文 | 内置规则数据化（DEFAULT_BUILTIN_RULES），全部规则全文可见 |
| 内置规则（名称+内容）与自定义规则（匹配+替换+类型）结构不一致 | 统一 schema：规则名称+匹配内容→替换内容+类型+启用开关 |
| 希望所有规则可修改可增删，改坏了能复原 | 内置规则可编辑（kind:data 三条含匹配/替换实义，行为型可改名称说明）；新增「复原默认」按钮 |
| 点击项目出现文本框、移开点击自动保存 | 点击名称/内容就地编辑，autofocus 全选，blur/外点/Enter 保存，Esc 取消 |
| 不明白「试跑预处理」用途 | 移除（与主面板 Before/After 预览重复） |
| 面板标题/页签浮动，关闭要滚回顶部 | 标题页签回归文档流，面板底部新增「关闭面板」按钮，动画改 transform（规避 WebView fixed 渲染错位） |
| 关于页首行显示 `# TTS Voice Lab v${VERSION}` | getReadmeContent 的 replace 搜索串在 worker 模板插值时被替换成 2.22.0 导致永远匹配不上；改用 '$'+'{VERSION}' 拼接 |
| glm key 没填但改动依然生效 | 属正常：文本/通配/正则规则为本地规则无需 Key；GLM 语义规则无 Key 时列表标注「未生效」 |
| emoji 图标杂乱 | 全部替换为单色 SVG 线条图标，sprite 集中定义（24+ symbol），一处定义处处 <use> |

### 实测发现并修复的两个深层 bug（热修 hotfix1/hotfix2）
1. **点击编辑不聚焦**：文本框出现后若用户不先点进输入框、直接点外部，blur 永不触发、不保存 → beginRuleEdit 渲染后 autofocus+select；并加 document 捕获阶段外点提交监听（切换行时先存旧行）
2. **规则刷新即丢（v2.22 以来一直存在）**：loadConfig 白名单合并 `if (S.config[k] !== undefined)`，而 builtinRules/ttsRules 是懒初始化键、默认 config 上不存在 → 保存的规则加载时被静默丢弃。修复为显式放行 {ttsRules, builtinRules, ttsRuleFlags}。用户上次会话保存的自定义规则因此丢失过，本版起真正持久化（浏览器实测：改名→刷新→保留）

### 验证
- 构建：canonical 字节回译一致、cooked 脚本 node --check 门禁（新增，防 /+/g 类全局语法死亡）、emoji/实体清零、3 处 ${VERSION} 精确
- 测试：test_v2221.js 163/163（73 项历史回归 + 统一规则模型/编辑提交/复原默认/导入导出/GLM 徽章/svgIcon/loadConfig 持久化/canonical 结构）
- 线上门禁 verify_v2221.py 全绿：served==canonical、30+ 函数定义、3 个旧函数确认移除、内联处理器全定义扫描、NV 代理业务 200（cache-buster 防边缘缓存误报）
- 无头浏览器交互探测：设置面板/规则 7+1 行渲染/点击编辑自动聚焦/外点保存/刷新持久化/历史与关于页签/关于首行 v2.22.1/底部关闭按钮/GLM 未生效徽章，全程控制台零错误

### 产物与脚本
- work/build/tts-voice-lab-v2.22.1.js（部署产物，286,692B，含真实密钥仅存本机）
- For_Agents/backups/tts-voice-lab-v2.22.1.js（脱敏归档）
- scripts/build_v2221.py（单文件全量构建：12 个替换阶段+门禁）
- scripts/build_test_v2221.py → test_v2221.js（从 v2.22 台架装配，规则段换新 API）
- scripts/verify_v2221.py（线上发版门禁）
- 发版记录：v2.22.1 09:43 UTC → hotfix1（聚焦+外点提交）09:46 UTC → hotfix2（loadConfig 持久化）09:50 UTC，均 HTTP 200

### 遗留
- git 历史中 v2.17 文件仍含旧 HMAC Key（上游 App 内嵌密钥无法轮换，新副本已脱敏）
- tts2 worker 仍为 v2.19 快照，建议对齐或下线
- 上游对短句停顿执行仍有随机性（input 侧信号已给足）

---

## v2.22.2（2026-09-30 18:10 GMT+8）—— 用户报告 UI 热修：设置面板不可见 + 太阳图标

### 用户反馈 → 处置对照
| 反馈 | 处置 |
|---|---|
| 点击设置按钮后只有一个半透明深色浮层，看不到面板 | 根因：v2.22.1 将面板隐藏机制从 right:-440px 改为 transform:translateX(105%)，但 `.settings-panel.open` 只写了 right:0（本来就是 0），漏写 transform 复位 → 面板永远停在屏幕外。修复：open 态补 `transform:translateX(0)`（与 toast .show 同款正确模式） |
| 设置按钮的 icon 为什么是太阳而不是齿轮 | 根因：i-gear symbol 画法本身是「中心圆 + 8 根放射短线」= 太阳。更换为标准齿轮轮廓（lucide settings 路径，stroke 线条风格与全 sprite 一致），单处定义全部 `<use>` 引用自动生效 |

### 举一反三审计
- 全页 JS 切换类（active/hidden-tab/open/show/visible）逐一对 CSS 规则核对：仅 `.settings-panel.open` 一处坏规则；.toast.show 同款 transform 复位写法正确（佐证修法）；.modal-overlay.open/.visible 均为 display 切换无此问题

### 验证（上轮教训针对性加固：面板可见性按计算样式断言）
- 构建门禁：以本会话取回的线上 2.22.1 worker 为基准（unescape 模板 == 线上下发 HTML 字节一致），canonical 字节回译一致、node --check、emoji 清零、3 处 ${VERSION} 精确
- 测试：test_v2222.js 168/168（163 项历史回归 + 面板 open transform 复位 + 旧太阳图删除断言 + 新齿轮路径断言 + worker VERSION 2.22.2 + README v2.22.2 条目）
- 本地无头探测（1280×900 / 375×812 双视口）：点击设置 → panelClass=open、transform=matrix(1,0,0,1,0,0)、桌面右缘贴齐 1280、移动端全宽 0→375、遮罩 block；底部「关闭面板」与右上 X 双路径同步移除 open、过渡落定 transform=441/393.75（=105% 移出屏幕）；关于页首行 v2.22.2；全程控制台零错误
- 线上门禁 verify_v2222.py 全绿（served==canonical、56 个内联处理器全定义、HOTFIX-1/2 专项断言、NV 代理业务 200）
- 生产真实点击探测：设置按钮 → 面板 860→1280 完全可见、齿轮路径 M12.22 2h-.44（真齿轮）、三页签切换、关于首行 v2.22.2、关闭后 441 移出、零报错

### 产物与脚本
- work/build/tts-voice-lab-v2.22.2.js（部署产物，288,888B，含真实密钥仅存本机）
- For_Agents/backups/tts-voice-lab-v2.22.2.js（脱敏归档）
- scripts/build_v2222.py / test_v2222.js / verify_v2222.py（可复用）
- 发版记录：v2.22.2 于 2026-09-30 10:07 UTC（18:07 GMT+8）部署，HTTP 200

### 教训沉淀
- 上轮探测只断言了 DOM 存在性与类切换，未断言计算样式/几何（getBoundingClientRect、getComputedStyle(transform)），导致「面板类加了 open 但 CSS 不生效」漏网。本版起交互探测一律加几何/计算样式断言
- 改「隐藏机制」类 CSS 时必须成对检查开/关两态规则（本例 base 态改了、open 态没跟上）

### 遗留
- git 历史中 v2.17 文件仍含旧 HMAC Key（上游 App 内嵌密钥无法轮换，新副本已脱敏）
- tts2 worker 仍为 v2.19 快照，建议对齐或下线

---

## v3.0.2（2026-12-25 18:08 GMT+8）—— 修复 NiceVoice 合成报错 70001007（tts2 灰度发版）

### 故障现象与根因分析
- **现象**：用户日志显示声音克隆全流程（`getUploadUrl` → R2 PUT → `saveRefAudio2` → `getSyncRefStatus`）全部返回 `200` 且音色就绪（`refId=16c61caa`），但提交 `/api/nv/tts` 时上游持续返回 `{"code":70001007,"msg":{"toast":"Please refresh the page and try again","toastZh":"请刷新页面后重试"}}`，连续重试后触发 `70002006` 限流。
- **根因**：
  1. `v2.19` 时期上游曾拒绝带签名的 `/clone/tts`，因此 Worker 中保留了 `/clone/tts` 与 `/clone/getItemByTaskSn` 不签名直转的特殊分支，而其余克隆管理接口走 `nvProxy`（带 HMAC-SHA256 签名）。
  2. 探查 NiceVoice 官网最新前端拦截器发现，上游已将 `/clone/tts` 升级为强制校验 HMAC-SHA256 签名（与克隆接口共用同一密钥及签名算法），同时将 `x-code` 由 `110` 升至 `117` 并附带 `x-timezone-offset`。未签名的 `/clone/tts` 请求会被直接拒绝并报 `70001007`。

### 修复内容（基于线上 tts2 v3.0.1 增量升级至 v3.0.2）
1. **统一签名转发**：移除 `/api/nv/*` 中对 `/clone/tts` 和 `/clone/getItemByTaskSn` 的未签名直转分支，全部接口统一经 `nvProxy` 携带 HMAC-SHA256 签名转发。
2. **对齐上游请求头**：`NV_APP_CODE` 从 `'110'` 更新为 `'117'`，`nvHeaders()` 新增 `'x-timezone-offset': '480'`。
3. **音频下载双源兜底**：前端 `nvGenerateSegment` 在下载合成结果时，若主 `audioUrl` 下载失败则自动回退至上游返回的 `audioUrl2`。
4. **版本同步**：Worker `VERSION`、页面 `<title>`、导航栏版本按钮、`APP_VERSION` 与 `README_CONTENT` 同步更新至 `v3.0.2`。

### 门禁与真实任务端到端验证（`https://tts2.lishuhang.com/`）
- **构建门禁**：`node --check` 校验 Worker ES Module 语法通过；渲染 `getHTML()` 提取内联 `<script>` 后 `node --check` 校验浏览器端 JS 语法通过。
- **线上部署**：部署至 Cloudflare Worker `tts2`（保留 `GLM_API_KEY` secret 绑定），验证 `https://tts2.lishuhang.com/` 返回 `v3.0.2` 且 `/api/glm/status` 返回 `{"serverKeyAvailable":true}`。
- **真实任务实测**（音源 `视频组-娱乐八卦.mp3`，文案为「顶流代拍转行泰山陪爬」前两段）：
  - 声音克隆：`getUploadUrl` → `nv-upload` → `saveRefAudio2` → `getSyncRefStatus` 全程 `200`（`refId=46d804fb`）。
  - 第 1 段（47 字）：`/api/nv/tts` 返回 `200` → 轮询 `success` → `/api/audio-proxy` 下载有效 MP3（48,360B，7.94s）。
  - 第 2 段（77 字，间隔 17s 冷却）：`/api/nv/tts` 返回 `200` → 轮询 `success` → `/api/audio-proxy` 下载有效 MP3（81,408B，13.63s）。

### 产物与状态
- `0929-tts/For_Agents/backups/tts-voice-lab-v3.0.2.js`（脱敏备份，`NV_HMAC_KEY` 已替换为 `<REDACTED>`）
- `0929-tts/scripts/build_v302.py`（v3.0.2 构建与双层语法门禁脚本）
- `0929-tts/scripts/verify_tts2_e2e.py`（tts2 端到端真实任务验证脚本）
- **发布状态**：仅更新 `https://tts2.lishuhang.com/`（Worker `tts2`）；生产环境 `https://tts.lishuhang.com/`（Worker `tts`，当前 `v3.0.1`）暂未改动，待人工测试无故障后同步。

### 主站同步（2026-12-25 20:39 GMT+8）
- 人工在 `https://tts2.lishuhang.com/` 测试确认无故障后，将 `tts2` 线上 `v3.0.2` 完整同步部署至生产环境 `https://tts.lishuhang.com/`（Worker `tts`，保留 `GLM_API_KEY` 与 `HF_TOKEN` secret 绑定）。
- 生产线上验证通过：页面标题为 `TTS语音实验室 v3.0.2`，`/api/glm/status` 返回 `{"serverKeyAvailable":true}`；实测 `/api/nv/tts` 返回 `200`（`taskSn=8008d7d34db891949db654cf84982fab`），`/api/nv/getItemByTaskSn` 返回 `statusStr=success`。

---

## v3.1.0（2026-12-28 10:44 GMT+8）—— 通用 NiceVoice 站内邮箱登录与多账号切换底座（tts2 灰度发版）

### 背景与需求
- 上游对未登录游客态 `/clone/tts` 启用每日 IP 次数限制（`code: 70001012`，`Daily guest limit reached. Sign in to continue generating audio.`），导致长文案合到一半报错中断。
- 团队成员多终端（台式机、手机、Windows 365）协作使用，需要无需打开 NiceVoice 官网即可在站内完成邮箱验证码登录，并具备通用的多账号保存、切换、验活与跨设备导入导出底座。

### 核心改动（基于 tts2 v3.0.2 升级至 v3.1.0）
1. **Worker 端鉴权与动态路由**：
   - 新增 `resolveNvAuth(request, env)`，支持客户端自定义凭据头（`x-nv-account` / `x-nv-token`）、可选服务端共享凭据 Secret（`NV_ACCOUNT` / `NV_TOKEN`）以及游客模式（`x-nv-auth-mode: guest`）。
   - `/api/nv/*` 自动按登录态切换上游前缀：已登录走 `/clone2/*`（携带对应 `x-account` 与 `x-token` 参与 HMAC-SHA256 签名），游客态保持 `/clone/*` 兼容。
   - 新增鉴权代理端点：`GET /api/nv/auth-status`、`POST /api/nv/auth/send-otp`（转发 `/login/v2/sendEmailOtp`）、`POST /api/nv/auth/verify-otp`（转发 `/login/v2/verifyEmailOtp`）、`POST /api/nv/auth/detail`（转发 `/user/detail`）、`POST /api/nv/auth/logout`。
2. **前端站内登录与通用账号切换底座**：
   - 顶部导航栏新增当前身份按钮（`#btnNavAccount`），一键直达「设置 → 账号」。
   - 设置面板新增「账号」子页签（`#settingsSubAccounts`）：
     - **站内邮箱验证码登录**：输入邮箱 → 发送验证码（60s 倒计时）→ 输入验证码完成登录并自动保存、切换、拉取账号详情，全程免进官网。
     - **手动录入 Token**（折叠表单）：支持直接填入 `Account ID` + `Token` 保存。
     - **已保存账号列表**：一键切换生效账号、单点查验登录态与额度、移除；支持 JSON 导出/导入（`accounts_tts_*.json`）用于多终端迁移。
   - **音色指纹缓存按账号隔离**：`tts_nv_fp_cache` 按 `accountScope:fp` 分桶，切换账号时自动清理会话缓存，防止跨账号误复用 `/clone2` `referenceId`。
   - **限额/过期快速失败与 1,000 字上限适配**：对 `70001012` / `70001006` / `20001000` 标记 `noRetry` 立即中止并输出中文引导提示；`cfgNvMaxChars` 上限放宽至 1,000（默认仍保持 180）。

### 门禁与线上验证（`https://tts2.lishuhang.com/`）
- **构建门禁**：Worker ES Module 与渲染后浏览器端内联 `<script>` 均通过 `node --check` 校验。
- **线上验证**：`https://tts2.lishuhang.com/` 已更新为 `v3.1.0`（保留 `GLM_API_KEY` secret）；`/api/nv/auth-status`、`send-otp`、`verify-otp`、`detail` 及游客态 `/api/nv/tts` 冒烟全部通过。
- **发布状态**：已部署至 `https://tts2.lishuhang.com/`（Worker `tts2`）；生产主站 `https://tts.lishuhang.com/`（`v3.0.2`）暂未改动，待人工在 `tts2` 实测邮箱验证码登录与切换无误后再同步。

### 产物
- `0929-tts/For_Agents/backups/tts-voice-lab-v3.1.0.js`（脱敏备份）
- `0929-tts/scripts/build_v310.py`（v3.1.0 构建与门禁脚本）

---

## TTS3 免费语音克隆实验室 v1.0.0（2026-12-28 11:28 GMT+8）—— 零 NiceVoice / 零费用多通道新站上线（`https://tts3.lishuhang.com/`）

### 目标与基础设施
- 新建 Cloudflare Worker `tts3`，绑定自定义域名 `https://tts3.lishuhang.com/`（Zone `lishuhang.com`），并配置 `GLM_API_KEY` secret。
- **彻底清空全部 NiceVoice / TurboVoice 代码**（审计门禁确认零残留），完整保留三步向导、多人对话播客分配、四类素材库（音源/BGM/片头/片尾）、读音替换规则、GLM 预处理、RMS 响度均衡、SRT 字幕与剪映工程导出。

### 实测核验与免费多通道架构
- **免费云端 Hugging Face Spaces（CF Worker 代理，解决国内访问与 CORS）**：
  1. **IndexTTS-2（默认主力 · `IndexTeam/IndexTTS-2-Demo`，ZeroGPU A10G）**：免参考文本、中文老板音色克隆极自然，真实端到端实测 **6.26 秒**完成上传+克隆+合成（输出 226KB / 5.13s WAV）。
  2. **ZipVoice CPU（兜底主力 · `k2-fsa/text-to-speech`，CPU-Basic）**：123M 中英混读零样本克隆，运行在免费 CPU 空间无 ZeroGPU 配额限制（实测 ~60s/段）；开启「ZeroGPU 失败自动回退」后，长程播客遇到 GPU 队列限额可自动切至 ZipVoice 继续合成。
  3. **E2-F5-TTS（`mrfakename/E2-F5-TTS`，ZeroGPU）**：经典中英混读克隆模型，支持空参考文本自动识别。
  - 支持在设置中填写用户自己 Duplicate 的自定义 `.hf.space` 域名及可选免费 `HF_TOKEN`。
- **纯浏览器与本地模式（零后端依赖）**：
  4. **纯浏览器本地模式**：内置 `Web Speech API` 零延迟实时试听与节奏校准，并自动检测浏览器 `WebGPU + shader-f16` 硬件支持状态（对应 OmniVoice / VocoLoco 浏览器端克隆门槛）。
  5. **本地推理端点桥接（`localhost`）**：支持直连本地运行的 OpenAI 兼容 TTS 接口（如本地 `CosyVoice` / `IndexTTS` / `Sopro`），复用整套三步向导与剪映导出流水线。

### 门禁与线上实测
- 构建门禁：零 NiceVoice 审计通过、Worker ES Module 与渲染后浏览器端 `<script>` 双层 `node --check` 通过。
- 线上实测（`https://tts3.lishuhang.com/`）：`/api/glm/status` 返回 `{"serverKeyAvailable":true}`；`/api/engines/status` 三个 HF 免费通道全部 `200 OK`；使用真实音源 `视频组-娱乐八卦.mp3` 端到端跑通 `IndexTTS-2` 克隆与音频下载（6.26s，5.13s 有效 WAV）。

### 产物
- `0929-tts/For_Agents/backups/tts3-free-lab-v1.0.0.js`
- `0929-tts/scripts/build_tts3.py`


---

## TTS Voice Lab v3.1.1（`tts2`）与 TTS3 v1.0.1（`tts3`）更新（2026-12-28 12:51 GMT+8）

### 1. `tts2.lishuhang.com` 升级 `v3.1.1`（修复站内邮箱 OTP 登录报错）
- **根因定位**：`v3.1.0` 在 `renderNvAccountsUI()` 中误调用了未定义的 `escapeHtml(...)`（脚本既有转义函数为 `escHtml(...)`），导致上游 `verifyEmailOtp` 返回 `code=200` 并保存登录态后，前端渲染列表抛出 `escapeHtml is not defined`，被 `try/catch` 捕获误报为验证异常，进而诱发重复提交触发 `code=70002005`。
- **修复内容**：
  - 将 `renderNvAccountsUI()` 中 `escapeHtml(...)` 统一改为 `escHtml(...)`，强化 `escHtml` 对单引号 `'` 的转义（`&#39;`），并补充 `function escapeHtml(s) { return escHtml(s); }` 兼容别名。
  - 新增 `formatNvAuthError(data, fallbackPrefix)`，对 `70002005`（验证码失效/已使用）、`20001000`（登录态过期）、`70001007`（签名异常）、`70001012`/`70001006`（当日额度耗尽）等上游错误码输出清晰中文提示。
  - 静态扫描全部 260 KB 内联 `<script>` 与 HTML 事件绑定，确认 `v3.1.x` 账号登录、列表渲染、切换、跨设备导入导出无其他未定义函数或 DOM 空指针。
- **部署与核验**：已部署至 Worker `tts2`（保留 `GLM_API_KEY` secret）；`https://tts2.lishuhang.com/` 返回 HTTP 200 并显示 `v3.1.1`，线上提取 `<script>` 通过 `node --check`。生产主站 `https://tts.lishuhang.com/`（`v3.0.2`）暂未同步，待人工验证 `tts2` 后再推进。

### 2. `tts3.lishuhang.com` 升级 `v1.0.1`（绑定 `HF_TOKEN` + 修复音频代理截断 + Space 复制评估）
- **绑定 `HF_TOKEN` Secret**：已为 Worker `tts3` 绑定测试账号 `lishuhang-me-coop` 的 `HF_TOKEN`（同步保留 `GLM_API_KEY`）；`/api/engines/status` 实测返回 `serverHfToken: true`，三路免费 HF 通道均 `200 OK`，团队访问无需手填 Token。
- **修复 `/api/audio-proxy` 流截断**：将 `/api/audio-proxy` 升级为带 HF Bearer 透传、完整 `ArrayBuffer` 缓冲、`Content-Length` 完整性校验及最多 3 次退避重试的稳健转发，前端同步增加请求头透传与失败重试，解决 `ZipVoice CPU` 大 WAV 下载偶发 `IncompleteRead` 问题。
- **专属 Space 复制评估**：核验三个上游公开 Gradio Space（均非 private/gated、48h 休眠）：
  - `IndexTeam/IndexTTS-2-Demo`（`zero-a10g`）与 `mrfakename/E2-F5-TTS`（`zero-a10g`）均可直接 Duplicate 至 `lishuhang-me-coop`（占 2 个免费 ZeroGPU 名额），可减少公共排队但共享 Free 账号每日 300s GPU 配额。
  - `k2-fsa/text-to-speech`（`cpu-basic`，ZipVoice）可直接 Duplicate 为专属 CPU-Basic Space，不占 ZeroGPU 配额且无每日 GPU 限额，适合作为长程播客独立兜底通道。

### 产物
- `0929-tts/For_Agents/backups/tts-voice-lab-v3.1.1.js`（脱敏备份）
- `0929-tts/For_Agents/backups/tts3-free-lab-v1.0.1.js`（脱敏备份）


---

## TTS Voice Lab v3.1.2（`tts2`）更新（2026-12-28 15:10 GMT+8）

### `tts2.lishuhang.com` 升级 `v3.1.2`（修复 `code=80003005` 音色缓存死循环 + 严格账号缓存隔离）
- **根因定位**：
  1. `S.audioSources` 与 `tts_nv_fp_cache` 中的旧版/跨账号 `refId`（如历史游客态 `/clone` 残留）缺少严格账号作用域校验，`nvFpCacheGet()` 还会回退读取无前缀键，且远端查验未能拦截失效 ID，导致失效 `refId` 被反复复用。
  2. 上游 `/api/nv/tts` 返回 `code=80003005`（参考声音不存在）时，`nvGenerateSegment()` 将其当作普通错误携带同一失效 `refId` 盲目重试 3 次，进入 Step 3 后再次命中会话缓存重复失败。
- **修复内容**：
  - **新增 `invalidateNvRefId(refId, voiceData)` 与 `80003005` 自动自愈**：在 `nvGenerateSegment()` 遇到 `code=80003005`（或 `toastZh` 含“参考声音不存在”）时，立即清除 `tts_nv_fp_cache`、`S.nvVerifiedRefs`、`S.nvVoiceCache`、`S.audioSources` 与 `S.speakerVoiceData` 中对应的失效 `refId`，自动调用 `nvCloneVoice(voiceData, true)` 强制重新上传训练 1 次音色，并立即使用新 `refId` 重试合成（单次自愈防死循环），同时通过回调同步更新 `nvGenerateAll` / `nvMultiSpeakerGenerate` / `auditionPreviewSegment` / 单段重生成中的活跃 `refId`。
  - **严格按账号作用域隔离缓存**：移除 `nvFpCacheGet()` 对无前缀旧键的回退；为 `S.audioSources`、`voiceData` 与 `S.nvVerifiedRefs` 引入 `nvReferenceScope` / `scope:refId` 绑定；远端查验 `nvVerifyRefIdRemote()` 要求 `data.code === 200 && data.data.error === 0`；切换/增删账号时同步刷新说话人音源缓存，删除音源时同步清理指纹缓存；`formatNvAuthError()` 补充 `80003005` 中文提示。
- **部署与核验**：已部署至 Worker `tts2`（保留 `GLM_API_KEY` secret）；`https://tts2.lishuhang.com/` 返回 HTTP 200 并显示 `v3.1.2`，线上提取 `<script>`（267 KB）通过 `node --check`。生产主站 `https://tts.lishuhang.com/`（`v3.0.2`）保持未动，待人工实测 `tts2` 后再同步。

### 产物
- `0929-tts/For_Agents/backups/tts-voice-lab-v3.1.2.js`（脱敏备份）

### 2026-12-30 16:31 (GMT+8) — `tts2` 升级至 `v3.1.4`（云端音色槽位自愈 + 上传重试 + `70002002` 熔断）
- **部署目标**：仅更新测试/预发布 Worker `tts2`（`https://tts2.lishuhang.com/`），线上 `tts`（`v3.0.2`）未改动；部署通过 `keep_bindings: ["secret_text"]` 保留 `GLM_API_KEY`（已复检 `settings`）。
- **核心修复**：
  1. **云端音色槽位自动回收（修复 `saveRefAudio2` `code=70001006`）**：非会员账号云端上限 3 个参考音色，满额时自动调用 `/clone2/getRefAudioList` 与 `/clone2/deleteRefAudio` 清理最早闲置槽位（保护当前多人任务活跃说话人）并自动重试一次；在「设置 → 账号」新增云端音色列表查看与手动删除按钮（`data-ref` 安全绑定）。
  2. **`/api/nv-upload` 3 次退避重试**：缓解大音频（~700KB WAV）偶发 `Failed to fetch` 上传中断。
  3. **多人克隆快速止损**：任一说话人克隆失败时立即弹窗展示真实错误（`S.nvLastCloneError`）并中止合成，不再跳过失败说话人继续空跑其余分段。
  4. **`code=70002002` 合成失败快速止损**：单段最多重试 1 次，连续 3 段触发 `70002002` 时立即熔断并弹窗提示（实测 NiceVoice 上游 `/clone2/tts` 在多账号下均返回 `70002002`，待上游恢复即可正常使用）。
- **验证与归档**：`node --check` 校验 Worker ESM 与线上渲染页面内联 `<script>` 均通过；脱敏备份归档至 `0929-tts/For_Agents/backups/tts-voice-lab-v3.1.4.js`。

### 2026-12-30 20:30 (GMT+8) — `tts2` 升级至 `v3.1.5`（彻底修复登录态 `/clone2/tts` `code=70002002`：上游域名迁移 `api.nicevoice.org`）
- **根因彻底查明**：
  - 通过与 NiceVoice 官网真实抓包逐字节比对确认：Payload（`{"text","referenceId"}`）与 `X-Sign` 签名完全一致，真正的差异是 `tts2` 里的 `NV_API_BASE` 仍沿用旧域名 `https://api.turbovoice.online`（其 `/clone/tts` 游客接口仍可用，但 `/clone2/tts` 已失效并恒返 `70002002`），而官网已切换至 `https://api.nicevoice.org`。
- **核心修复**：
  1. 将 `NV_API_BASE` 从 `https://api.turbovoice.online` 切换至 `https://api.nicevoice.org`，并补齐标准浏览器请求头。
  2. 新增 Worker 端轻量签名接口 `POST /api/nv/sign`（`NV_HMAC_KEY` 不落前端）与前端 `nvPostDirectOrProxy()`，登录态优先浏览器直连 `https://api.nicevoice.org/clone2/tts`，直连受阻时自动无感回退 Worker 代理（双保险）。
  3. 首页 HTML 响应头改为 `Cache-Control: no-cache, must-revalidate`，避免版本更新后边缘缓存旧页。
- **端到端实测验证**：
  - `POST https://tts2.lishuhang.com/api/nv/tts`（账号 `8031bfd4-...`，音色 `af02f2bf`）直接返回 `code=200`（`taskSn=51babd10e54537ec18459d343fc49959`，`remainingDailyTasks=16`），轮询 `getItemByTaskSn` 成功产出可播放 MP3。
  - `GLM_API_KEY` secret 已复检保留；线上内联 `<script>` 通过 `node --check`；脱敏备份归档至 `0929-tts/For_Agents/backups/tts-voice-lab-v3.1.5.js`。
