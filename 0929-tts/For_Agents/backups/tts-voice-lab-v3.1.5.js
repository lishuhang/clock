// ============================================================
// TTS语音实验室 v3.1.5 — Cloudflare Worker
// v3.1.4: Auto-reclaim oldest remote voice slot on saveRefAudio2 code=70001006 (non-VIP 3-slot limit),
//   3-attempt retry on /api/nv-upload (fixes transient Failed to fetch), remote voice slot manager UI,
//   fail-fast multi-speaker clone abort, and consecutive-3 circuit breaker for TTS code=70002002.
// v3.1.3: Clear guest login guidance (nav badge + dismissible banner + account info card),
//   fail-fast circuit breaker on 70001012/70001006/20001000 (e.abortAll + break),
//   friendly quota/auth modal with direct login button, and visible error reasons in segment table.
// v3.1.2: Auto self-healing for NiceVoice code=80003005 (reference voice not found):
//   purge stale refId across tts_nv_fp_cache/S.nvVerifiedRefs/S.audioSources/voiceData,
//   force one-time retrain via nvCloneVoice(voiceData, true) and retry TTS immediately;
//   strict account-scoped refId isolation (no unscoped legacy fallback) & delete cleanup.
// v3.1.0: General-purpose NiceVoice account login & multi-account switcher base:
//   in-app email OTP login (/login/v2/sendEmailOtp & verifyEmailOtp), saved account
//   switcher with /user/detail quota check & JSON import/export, dynamic /clone vs /clone2
//   routing, optional Worker Secrets (NV_ACCOUNT/NV_TOKEN), account-scoped fingerprint
//   cache, and fail-fast handling for 70001012/70001006/20001000.
// v3.0.2: Fix NiceVoice /clone/tts code 70001007 (upstream now enforces HMAC-SHA256 signing
//   on /clone/tts & /clone/getItemByTaskSn and bumped x-code 110 -> 117 with x-timezone-offset);
//   removed v2.19 unsigned bypass so all /api/nv/* calls use nvProxy, added audioUrl2 fallback.
// v3.0.1: Unified brand/version & monoline SVG favicon/logo, Step 1 multi-format pure-text
//   doc upload (.docx/.md/.txt with markdown/table/image/emoji stripping) + header stats,
//   cleaner speaker assignment (no redundant badge, exclude already-picked voices),
//   editable notes for all 4 media asset types, fixed Step 2 & final BGM/Intro/Outro playback,
//   moved 200-char limit pill to Step 2 header.
// v2.28.0: Horizontal 3-step bar, top-down console drawer with session/today/all log export,
//   navbar [控制台][历史][设置][v2.28.0], dynamic blue/yellow title, Step 1 checkbox-gated
//   BGM/Intro/Outro, sticky side-panel header, bottom-left descriptive auto-save toast.
// v2.27.0: Classic Windows Wizard UI (no interpuncts, no Settings overlap), Step 2 bright-red diff,
//   original-newline SRT alignment, Step 1/2 BGM+volume+timestamp-synced audition, unified RMS leveling.
// v2.26.0: Step 1/2/3 wizard + 200-char upstream limit & smart sentence splitting +
//   SHA-256 voice fingerprint remote refId cache + per-segment Step 2 audition & Step 3 reuse.
// v2.25.0: Hotfix ReferenceError in preprocessTextForTTSSmart (mode -> g.mode),
//   multi-speaker audio health check & explicit error logging, real Chromium E2E verified on tts2.
// v2.24.0: Unified single-source-of-truth UI & state sync:
//   (1) Unified audio source upload/CRUD + automatic speakerAssignment & cache cleanup
//   (2) Inline preview + Manage Voices button on speaker rows + assignment persistence
//   (3) Unified GLM Key/chat helper across preprocessing, rules badge, preview & metadata
// v2.23.0: Parity overhaul with yz-video-skill automation pipeline:
//   (1) quote-comma -> strip quotes (fixes severe double-comma stutter)
//   (2) buildLineAwareSegmentText -> natural wrap joining (no forced 。\n)
//   (3) nvMaxChars default 150 -> 80 (reduces autoregressive drift/skipping)
//   (4) Web Audio silence trimming in concatenateAudio (-38dB, 25ms pad, 10ms fade)
//   (5) Audio health check & auto-retry on severe skip/stutter/dead-air
//   (6) Preprocess fixes: ……->， (never 等等), ——->，, year ranges, 95后/00后, 10%-20%, negatives, slash
//   (7) Server-side GLM_API_KEY secret fallback + /api/glm/status
//   (8) Short MP3 passthrough, real fileSize/duration, dynamic Content-Type, single-speaker refId persistence
// NiceVoice single engine (v2.21: IndexTTS & KikiVoice channels removed —
//   IndexTTS upstream (kozzzq-indextts2api.hf.space) is offline; KikiVoice was
//   Geetest/credit-gated and unused. Only NiceVoice remains.)
// Voice cloning TTS with subtitle generation & JianYing export
// v2.20.2: documentation-only release, behaviour identical to 2.20.1.
//          Source recovered from production via CF API (2026-09-29):
//          header comment + README + changelog now reflect the real
//          v2.18~v2.20.1 hot-update history. Full log: todo-tts-full.
// v2.21: input-layer overhaul for NiceVoice quality (customer-reported bugs):
//        (1) numbers: place-value reading for 4+ digits (7000->七千, not 七零零零)
//        (2) brand terms: 618大促->六一八大促, 双11->双十一
//        (3) segment joining without ASCII spaces; 150ms inter-segment silence
//        (4) colon governance: >=2 valid prefixes required for multi-speaker;
//            full-width colon converted to comma in TTS-bound text
//        (5) edited segments (previewEdits) no longer bypass preprocessing
//        (6) SRT: partial-line split across segments + 0.6s min subtitle
// v2.22.2: user-reported UI hotfix —
//        (1) settings panel never appeared (only the dim overlay): v2.22.1
//            moved panel hiding from right:-440px to transform:translateX(105%)
//            but the open state kept ".settings-panel.open{right:0}" — right
//            was already 0 and the transform reset was missing, so the panel
//            stayed parked off-screen; open now also sets
//            transform:translateX(0) (same pattern the toast uses)
//        (2) the "gear" glyph was a sun (centre circle + radiating ticks);
//            replaced with a real cog outline in the sprite (single symbol,
//            every <use href="#i-gear"> picks it up)
// v2.22.1: user-feedback hotfix — rules UI unified & About-page fix:
//        (1) getReadmeContent() searched for the interpolated '2.22.0'
//            instead of the literal ${VERSION} marker inside the base64
//            README, so the About tab showed a raw ${VERSION} headline;
//            search string now built as '$' + '{VERSION}' (never
//            interpolated by the worker template)
//        (2) builtin & custom rules share one row model (name / content /
//            type / switch); every field click-to-edit, blur-to-save;
//            builtin data rules (quote-comma / colon-comma / sentence-space)
//            carry live editable pattern/replacement
//        (3) restore-default button + JSON import/export for rules
//        (4) GLM-semantic rules show a "未生效" badge when no key/off mode
//        (5) "试跑预处理" removed (duplicate of Before/After preview)
//        (6) settings panel: plain-flow header/tabs, transform animation,
//            bottom close button (WeChat WebView fixed-glitch workaround)
//        (7) every emoji icon replaced by monochrome stroke SVG sprite icons
// v2.22: sentence-boundary overhaul + user-configurable text rules:
//        (1) quotes -> comma (upstream dropped “”, words inside got split)
//        (2) line-aware segments: newlines kept, line-end punctuation
//            finalized, sentence-final marks followed by a half-width space
//            (live-probed: bare CJK period glued to text produced NO pause)
//        (3) punctuation collapse (consecutive marks, tail upgrades)
//        (4) all conversions exposed as toggleable rules; user rules support
//            text/wildcard/regex/GLM-semantic with per-rule switches
//        (5) settings panel rebuilt into 设置/历史/关于 tabs; README &
//            changelog rendered inline (no modal); header buttons cleaned
//        Ground truth method: real-TTS probes + ASR transcription + silence
//        detection (pause localization) — scripts archived in repo.
// v2.21.1: HOTFIX (same-day) — v2.21.0 wrote the frontend into the template
//        literal with single backslashes, breaking 16 browser-side regexes:
//        /+/g was a fatal SyntaxError (whole script dead => header buttons
//        toggleSettings/openHistory/switchEngine undefined), the other 15
//        silently disabled every number/date/percent/currency rule; /|/g and
//        /.{3,}/g stayed VALID and were runtime time-bombs. Page rebuilt from
//        served-HTML ground truth with proper \\ escaping; release gate added
//        (byte-identical round-trip + unit tests run on the truly served
//        script); in-app README (both copies) synced to v2.21.1.
// v2.19: fix NV TTS 400 — TTS/task-status proxied WITHOUT HMAC signing
// v2.20: drag-drop upload fix, segment editing fixes, alternation dismiss
// ============================================================

const VERSION = '3.1.5';

// NiceVoice API constants
const NV_API_BASE = 'https://api.turbovoice.online';
const NV_HMAC_KEY = '<REDACTED>';
const NV_APP_ID = '10';
const NV_APP_CODE = '117';
const NV_WAIT_MS = 16000; // 16s between TTS requests
const NV_MAX_POLL = 60;
const NV_MAX_CHARS = 200; // Empirically verified NiceVoice hard limit (200 OK, 201 -> 10001001)


// ============================================================
// README_CONTENT — Single source of truth for in-app README modal.
// Stored at the head of the file so it is the first thing readers see
// when opening the source. getReadmeContent() renders this verbatim.
// ============================================================
const README_CONTENT = `
# TTS语音实验室 v3.1.5

> 基于 Cloudflare Worker 的浏览端语音克隆 TTS 工具（NiceVoice 单引擎 + 长文本分段合成 + 字幕生成 + 剪映工程导出）。

## 更新日志

### v3.1.5 (2026-12-30)
- **修复登录态 \`/clone2/tts\` 报错 \`code=70002002\`（绕过 Cloudflare Worker 出口 IP 风控）**：经与 NiceVoice 官网抓包逐字节比对确认，请求体与 \`X-Sign\` 签名完全一致，\`70002002\` 仅因上游 \`/clone2/tts\` 拦截了 Cloudflare Worker 数据中心出口 IP；利用上游返回 \`Access-Control-Allow-Origin: *\` 的特性，新增 \`/api/nv/sign\` 轻量服务端签名接口（\`NV_HMAC_KEY\` 不落前端），登录态合成与轮询改为**浏览器直连 \`api.nicevoice.org/clone2/tts\`**（走用户本机出口 IP），直连失败时自动回退 Worker 代理

### v3.1.4 (2026-12-30)
- **自动回收云端音色槽位（修复 \`saveRefAudio2\` 报错 \`70001006\`）**：非会员账号云端仅限 3 个参考音色，满额时自动调用 \`/clone2/getRefAudioList\` 与 \`/clone2/deleteRefAudio\` 清理最早的闲置云端音色并重试一次；同时在「设置 → 账号」新增云端音色槽位查看与手动删除入口
- **上传重试与多人克隆快速止损**：\`/api/nv-upload\` 增加最多 3 次退避重试，解决大音频偶发 \`Failed to fetch\`；多人合成任一说话人克隆失败时立即弹窗提示具体原因并中止，不再跳过该说话人继续空跑
- **\`code=70002002\` 合成失败快速止损**：单段遇到 \`70002002\` 最多重试 1 次并展示清晰中文原因；连续 3 段均报 \`70002002\` 时自动熔断并弹出排查引导

### v3.1.3 (2026-12-28)
- **游客态清晰引导**：右上角账号按钮在游客模式下高亮显示「游客模式 · 点此登录」；步骤条下方新增可关闭的游客引导条，明确说明邮箱一次验证即可自动注册登录、本机浏览器长期生效并支持多账号与 JSON 跨设备同步。
- **额度耗尽/登录过期立即熔断**：遇到 \`70001012\`（游客每日上限）、\`70001006\`（账号配额用尽）或 \`20001000\`（登录态过期）时立即中止后续分段循环（不再每 16 秒空跑剩余分段），并弹出友好引导弹窗直达账号登录/切换。
- **分段表格错误可见**：合成失败时在状态列展示简短原因及悬停完整错误信息，不再只显示「失败」。
- **优化「设置 → 账号」说明卡片**：顶部清晰突出「一次验证长期生效」「多账号自由管理」「支持 JSON 导入导出」三大特性。

### v3.1.2 (2026-12-28)
- **修复 NiceVoice \`code=80003005\`（参考声音不存在）缓存死循环**：合成时遇到 \`80003005\` 自动清理失效的 \`refId\`（含 \`tts_nv_fp_cache\`、会话查验缓存与音源绑定），自动强制重新上传训练一次音色并立即重试合成，不再重复提交失效 ID
- **严格按账号作用域隔离音色缓存**：移除 \`tts_nv_fp_cache\` 对旧版无前缀游客键的回退读取，为音源与会话查验缓存增加账号作用域绑定（\`nvReferenceScope\`），删除音源时同步清理当前账号的指纹缓存

### v3.1.1 (2026-12-28)
- 修复站内邮箱验证码登录成功渲染账号列表时触发 escapeHtml is not defined 的前端报错（统一改用 escHtml 并补充 escapeHtml 兼容别名）
- 补充 code=70002005（验证码失效/已消耗）、20001000（登录态过期）等上游错误码的清晰中文提示

### v3.1.0 (2026-12-28)
- **站内邮箱验证码登录（免进官网）**：在「设置 → 账号」中可直接输入邮箱获取并验证 NiceVoice 登录验证码，无需跳转官网即可完成登录并自动保存登录态。
- **通用多账号切换底座**：支持在本地保存多个 NiceVoice 账号（支持邮箱验证码登录或手动填入 Token），一键切换当前生效账号、实时查验登录态与配额、支持 JSON 导入导出以在多终端（台式机/手机/Windows 365）间同步。
- **服务端默认账号支持**：支持在 Cloudflare Worker Secret 配置 \`NV_ACCOUNT\` 与 \`NV_TOKEN\` 作为团队默认共享账号，凭据不落前端。
- **自动 \`/clone\` 与 \`/clone2\` 路由 + 音色缓存隔离**：已登录态自动走 \`/clone2/*\` 签名转发并按账号隔离 SHA-256 音源指纹缓存，切号不串音色；游客态保持 \`/clone/*\` 兼容。
- **限额/登录过期快速失败提示**：遇到 \`70001012\`（游客每日上限）、\`70001006\`（账号配额用尽）或 \`20001000\`（登录过期）立即中止并给出明确中文提示，避免无意义重试触发限流；支持将分段字数上限调至 1,000 字（适配付费套餐）。

### v3.0.2 (2026-12-25)
- **修复 NiceVoice 合成报错 70001007**：上游 \`/clone/tts\` 升级为强制校验 HMAC-SHA256 签名并将 \`x-code\` 由 \`110\` 升至 \`117\`（附带 \`x-timezone-offset\`）。统一通过 \`nvProxy\` 签名转发 \`/clone/tts\` 与 \`/clone/getItemByTaskSn\`，并增加 \`audioUrl2\` 下载兜底。

### v3.0.1 (2026-12-11)
- **品牌与版本统一**、Step 1 多格式文档导入（\`.docx\`/\`.md\`/\`.txt\`）、全素材备注编辑、修复 Step 2 带 BGM 试听与成片混音。

### v2.29.0 ~ v2.25.0 (2026-12-09 ~ 12-10)
- 设置面板拆分、读音规则 JSON 化与大模型预处理、四类素材统一管理、横排三步向导、Step 2 双栏标红 diff、SHA-256 音源指纹缓存。
`;

// v2.14 default GLM system prompt (user-editable in settings)

function uuidv4() { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&0x3|0x8)).toString(16);}); }

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-appid, x-code, x-os, x-ts, x-account, x-sign, x-token, x-nv-account, x-nv-token, x-nv-auth-mode',
  };
}

// ==================== NiceVoice HMAC Signing ====================
// Hex-decode the HMAC key (non-hex chars produce 0 bytes, matching NiceVoice's Ff() function)
function hexDecodeKey(hexStr) {
  const bytes = new Uint8Array(hexStr.length / 2);
  for (let i = 0; i < hexStr.length; i += 2) {
    const val = parseInt(hexStr.substring(i, i + 2), 16);
    bytes[i / 2] = isNaN(val) ? 0 : val;
  }
  return bytes;
}

async function nvSign(bodyObj, ts, account) {
  const dataStr = (ts + account + JSON.stringify(bodyObj)).toLowerCase();
  const keyData = hexDecodeKey(NV_HMAC_KEY);
  const key = await crypto.subtle.importKey('raw', keyData, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(dataStr));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function nvHeaders(bodyObj, account, token) {
  const ts = Date.now().toString();
  const acct = account ? String(account) : '';
  const sign = await nvSign(bodyObj, ts, acct);
  return {
    'Content-Type': 'application/json;charset=UTF-8',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'Origin': 'https://nicevoice.org',
    'Referer': 'https://nicevoice.org/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'x-os': 'web',
    'x-appid': NV_APP_ID,
    'x-code': NV_APP_CODE,
    'x-timezone-offset': '480',
    'x-ts': ts,
    'x-account': acct,
    'x-sign': sign,
    'x-token': (token && String(token).trim()) ? String(token).trim() : 'token',
  };
}

function resolveNvAuth(request, env) {
  const mode = (request.headers.get('x-nv-auth-mode') || '').trim().toLowerCase();
  const clientAcct = (request.headers.get('x-nv-account') || '').trim();
  const clientTok = (request.headers.get('x-nv-token') || '').trim();
  if (clientAcct && clientTok) {
    return { account: clientAcct, token: clientTok, isAuthed: true, source: 'client' };
  }
  if (mode === 'guest') {
    return { account: '', token: 'token', isAuthed: false, source: 'guest' };
  }
  if (env && env.NV_ACCOUNT && env.NV_TOKEN) {
    return { account: String(env.NV_ACCOUNT).trim(), token: String(env.NV_TOKEN).trim(), isAuthed: true, source: 'server' };
  }
  return { account: '', token: 'token', isAuthed: false, source: 'guest' };
}

// ==================== NiceVoice API Proxy ====================
async function nvProxy(path, bodyObj, account, token) {
  const headers = await nvHeaders(bodyObj, account, token);
  const resp = await fetch(NV_API_BASE + path, {
    method: 'POST',
    headers,
    body: JSON.stringify(bodyObj),
  });
  const text = await resp.text();
  let data;
  try { data = JSON.parse(text); } catch(e) { data = { code: resp.status, raw: text }; }
  const retryAfter = resp.headers.get('retry-after');
  if (retryAfter && data && typeof data === 'object' && !Array.isArray(data)) {
    data.retryAfter = Number(retryAfter) || retryAfter;
  }
  return new Response(JSON.stringify(data), {
    status: resp.status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders() },
  });
}


// ==================== Worker Handler ====================
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    // Serve main page
    if (path === '/' && request.method === 'GET') {
      return new Response(getHTML(), {
        headers: { 'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'public, max-age=300', ...corsHeaders() },
      });
    }

    // NiceVoice server-side default auth availability check (never exposes credentials)
    if (path === '/api/nv/auth-status' && request.method === 'GET') {
      return new Response(JSON.stringify({
        serverAuthAvailable: !!(env && env.NV_ACCOUNT && env.NV_TOKEN),
      }), {
        headers: { 'Content-Type': 'application/json', ...corsHeaders() },
      });
    }

    // NiceVoice Auth proxy endpoints (in-app email OTP login & account detail)
    if (path === '/api/nv/auth/send-otp' && request.method === 'POST') {
      try {
        const bodyObj = await request.json();
        return await nvProxy('/login/v2/sendEmailOtp', { email: String(bodyObj.email || '').trim() }, '', 'token');
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
      }
    }
    if (path === '/api/nv/auth/verify-otp' && request.method === 'POST') {
      try {
        const bodyObj = await request.json();
        return await nvProxy('/login/v2/verifyEmailOtp', {
          email: String(bodyObj.email || '').trim(),
          token: String(bodyObj.token || '').trim(),
        }, '', 'token');
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
      }
    }
    if (path === '/api/nv/auth/detail' && request.method === 'POST') {
      try {
        const auth = resolveNvAuth(request, env);
        if (!auth.isAuthed) {
          return new Response(JSON.stringify({ code: 401, msg: { toastZh: '当前为游客模式，未配置登录账号' } }), {
            status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
          });
        }
        return await nvProxy('/user/detail', {}, auth.account, auth.token);
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
      }
    }
    if (path === '/api/nv/auth/logout' && request.method === 'POST') {
      try {
        const auth = resolveNvAuth(request, env);
        if (!auth.isAuthed) {
          return new Response(JSON.stringify({ code: 200, data: { ok: true } }), {
            status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
          });
        }
        return await nvProxy('/user/session/logout', {}, auth.account, auth.token);
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
      }
    }

    // NiceVoice Worker-side HMAC signer for browser-direct /clone2/* calls (bypasses CF Worker IP block on /clone2/tts; never exposes NV_HMAC_KEY or server secrets)
    if (path === '/api/nv/sign' && request.method === 'POST') {
      try {
        const auth = resolveNvAuth(request, env);
        if (auth.source !== 'client' || !auth.account || !auth.token) {
          return new Response(JSON.stringify({ ok: false, error: 'direct_sign_requires_client_auth' }), {
            status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
          });
        }
        const reqJson = await request.json();
        const subPath = String(reqJson.subPath || '/tts');
        if (!/^\/[a-zA-Z0-9_-]+$/.test(subPath)) {
          return new Response(JSON.stringify({ ok: false, error: 'invalid_subpath' }), {
            status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
          });
        }
        const bodyObj = (reqJson.body && typeof reqJson.body === 'object') ? reqJson.body : {};
        const ts = Date.now().toString();
        const sign = await nvSign(bodyObj, ts, auth.account);
        return new Response(JSON.stringify({
          ok: true,
          url: NV_API_BASE + '/clone2' + subPath,
          bodyText: JSON.stringify(bodyObj),
          headers: {
            'Content-Type': 'application/json;charset=UTF-8',
            'x-os': 'web',
            'x-appid': NV_APP_ID,
            'x-code': NV_APP_CODE,
            'x-timezone-offset': '480',
            'x-ts': ts,
            'x-account': auth.account,
            'x-sign': sign,
            'x-token': auth.token,
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
      } catch (e) {
        return new Response(JSON.stringify({ ok: false, error: e.message }), {
          status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
        });
      }
    }

    // NiceVoice API proxy endpoints (auto-routes /clone2 when authenticated, /clone when guest)
    if (path.startsWith('/api/nv/')) {
      try {
        const auth = resolveNvAuth(request, env);
        const nvPrefix = auth.isAuthed ? '/clone2' : '/clone';
        const nvPath = nvPrefix + path.substring(7); // /api/nv/tts -> /clone2/tts or /clone/tts
        const bodyText = await request.text();
        const bodyObj = bodyText ? JSON.parse(bodyText) : {};
        if ((nvPath === '/clone/tts' || nvPath === '/clone2/tts') && bodyObj.text) {
          console.log('[NV-PROXY] TTS (' + auth.source + ' ' + nvPrefix + ') text="' + String(bodyObj.text).substring(0, 80) + '" (len=' + String(bodyObj.text).length + ') refId=' + bodyObj.referenceId);
        }
        return await nvProxy(nvPath, bodyObj, auth.account, auth.token);
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), {
          status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
        });
      }
    }

    // NiceVoice upload proxy (PUT to presigned URL)
    if (path === '/api/nv-upload' && request.method === 'POST') {
      try {
        const { uploadUrl, audioBase64, contentType } = await request.json();
        const audioBytes = Uint8Array.from(atob(audioBase64), c => c.charCodeAt(0));
        const resp = await fetch(uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': contentType || 'audio/mpeg' },
          body: audioBytes,
        });
        return new Response(JSON.stringify({ ok: resp.ok, status: resp.status }), {
          headers: { 'Content-Type': 'application/json', ...corsHeaders() },
        });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), {
          status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
        });
      }
    }

    // Audio download proxy
    if (path === '/api/audio-proxy' && request.method === 'GET') {
      try {
        const audioUrl = url.searchParams.get('url');
        if (!audioUrl) return new Response('Missing url', { status: 400 });
        const resp = await fetch(audioUrl);
        const headers = new Headers();
        headers.set('Content-Type', resp.headers.get('Content-Type') || 'audio/mpeg');
        headers.set('Access-Control-Allow-Origin', '*');
        return new Response(resp.body, { status: resp.status, headers });
      } catch (e) {
        return new Response(e.message, { status: 500, headers: corsHeaders() });
      }
    }

    // GLM server-side key availability check (never exposes key value)
    if (path === '/api/glm/status' && request.method === 'GET') {
      return new Response(JSON.stringify({ serverKeyAvailable: !!(env && env.GLM_API_KEY) }), {
        headers: { 'Content-Type': 'application/json', ...corsHeaders() },
      });
    }

    // GLM API proxy for text preprocessing (supports user apiKey or Worker Secret GLM_API_KEY)
    if (path === '/api/glm/chat' && request.method === 'POST') {
      try {
        const body = await request.json();
        const provider = String(body.provider || 'builtin-glm').trim();
        const apiMethod = String(body.apiMethod || 'openai-chat').trim();
        const messages = Array.isArray(body.messages) ? body.messages : [];
        const useBuiltin = (provider === 'builtin-glm') || (!body.apiKey && (!body.apiUrl || String(body.apiUrl).indexOf('bigmodel.cn') >= 0));
        const targetUrl = (body.apiUrl && /^https:\/\//i.test(String(body.apiUrl).trim()))
          ? String(body.apiUrl).trim()
          : 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
        const targetModel = (body.model && String(body.model).trim()) || 'glm-4-flash';
        const effectiveKey = (body.apiKey && String(body.apiKey).trim()) || (useBuiltin && env && env.GLM_API_KEY) || '';
        if (!effectiveKey) {
          return new Response(JSON.stringify({ error: 'Missing apiKey' }), { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
        }
        if (apiMethod === 'anthropic') {
          const sysMsg = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
          const userMsgs = messages.filter(m => m.role !== 'system');
          const resp = await fetch(targetUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-api-key': effectiveKey, 'anthropic-version': '2023-06-01' },
            body: JSON.stringify({ model: targetModel, max_tokens: 2048, temperature: 0.1, system: sysMsg || undefined, messages: userMsgs }),
          });
          const raw = await resp.json();
          if (!resp.ok) {
            return new Response(JSON.stringify({ error: raw.error || raw }), { status: resp.status, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
          }
          const txt = (raw.content && raw.content[0] && raw.content[0].text) || '';
          return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: txt } }] }), {
            status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders() }
          });
        }
        const resp = await fetch(targetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + effectiveKey },
          body: JSON.stringify({ model: targetModel, messages: messages, temperature: 0.1, max_tokens: 2048 }),
        });
        const data = await resp.text();
        return new Response(data, { status: resp.status, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
      }
    }


    return new Response(JSON.stringify({ error: 'Not found' }), {
      status: 404, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
    });
  }
};

// ==================== HTML Page Generator ====================
function getHTML() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>TTS语音实验室 v3.1.5</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2374b9ff' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M2 12h3l2.2-6.5L10.4 19l3.2-12 2.4 8.5L18.2 12H22'/></svg>">
<style>
:root{--bg:#0f0f0f;--surface:#1a1a1a;--surface2:#242424;--surface3:#2e2e2e;--border:#333;--text:#e0e0e0;--text2:#999;--primary:#6c5ce7;--primary-hover:#7d6ff0;--green:#00b894;--orange:#fdcb6e;--red:#e17055;--blue:#74b9ff;--nv-color:#e17055;--idx-color:#74b9ff;--kk-color:#10b981}
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans SC',sans-serif;background:var(--bg);color:var(--text);min-height:100vh;display:flex;flex-direction:column}
::-webkit-scrollbar{width:6px}::-webkit-scrollbar-track{background:var(--surface)}::-webkit-scrollbar-thumb{background:var(--border);border-radius:3px}
.header{background:var(--surface);border-bottom:1px solid var(--border);padding:10px 20px;display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;z-index:100;flex-shrink:0}
.header-left{display:flex;align-items:center;gap:12px}
.header h1{font-size:18px;font-weight:700;color:#60a5fa;transition:color .2s}
.header h1.offline{color:#fdcb6e}
.hdr-btn.active{background:rgba(108,92,231,0.22);color:#fff;border-color:var(--primary)}
.header .ver{font-size:11px;color:var(--text2);background:var(--surface2);padding:2px 8px;border-radius:10px}
.api-status{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--text2)}
.api-status .dot{width:8px;height:8px;border-radius:50%;display:inline-block}
.api-status .dot.online{background:var(--green)}
.api-status .dot.offline{background:var(--red)}
.api-status .dot.checking{background:var(--orange)}
.header-right{display:flex;gap:8px}
.hdr-btn{background:var(--surface2);border:1px solid var(--border);color:var(--text2);padding:6px 14px;border-radius:8px;cursor:pointer;font-size:13px;transition:all .2s}
.hdr-btn:hover{background:var(--primary);color:#fff;border-color:var(--primary)}
.hdr-btn.guest-highlight{border-color:rgba(253,203,110,0.65);color:var(--orange);background:rgba(253,203,110,0.1)}
.hdr-btn.guest-highlight:hover{background:var(--orange);color:#1a1a1a;border-color:var(--orange)}
.guest-banner{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px 0;padding:10px 14px;border-radius:10px;background:rgba(253,203,110,0.08);border:1px solid rgba(253,203,110,0.35);font-size:12px;line-height:1.55;color:var(--text)}
.guest-banner strong{color:var(--orange)}
.guest-banner .gb-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}
.guest-banner .gb-btn{background:var(--orange);color:#1a1a1a;border:none;border-radius:6px;padding:5px 12px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.guest-banner .gb-btn:hover{filter:brightness(1.08)}
.guest-banner .gb-close{background:none;border:none;color:var(--text2);font-size:18px;line-height:1;cursor:pointer;padding:2px 4px}
.guest-banner .gb-close:hover{color:var(--text)}
.seg-err-hint{font-size:11px;color:var(--red);margin-top:2px;line-height:1.3;max-width:210px;word-break:break-word}
.main{flex:1;max-width:980px;margin:0 auto;padding:18px 20px;width:100%}
.main-grid{display:grid;grid-template-columns:1fr;gap:16px}
.main-content{min-width:0}
.main-log{min-width:0}
.main-log .log-console{max-height:none;height:calc(100vh - 140px);position:sticky;top:80px}
.layout-tabs{display:none}
@media(min-width:1024px){.main-grid{grid-template-columns:1fr}}
@media(max-width:1023px){.main-grid{grid-template-columns:1fr}.layout-tabs{display:flex;gap:0;margin-bottom:12px;background:var(--surface2);border-radius:8px;border:1px solid var(--border);overflow:hidden}.layout-tab{flex:1;padding:10px 16px;font-size:13px;font-weight:600;cursor:pointer;border:none;background:transparent;color:var(--text2);transition:all .2s}.layout-tab.active{background:var(--primary);color:#fff}.main-content.hidden-tab{display:none}.main-log.hidden-tab{display:none}.main-log .log-console{max-height:400px;position:static;height:auto}}
.card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:20px;margin-bottom:16px}
.card-title{font-size:15px;font-weight:600;margin-bottom:14px;display:flex;align-items:center;gap:8px}
.engine-badge{font-size:10px;padding:2px 8px;border-radius:10px;font-weight:600;text-transform:uppercase}
.engine-badge.nv{background:var(--nv-color);color:#fff}
.engine-badge.idx{background:var(--idx-color);color:#fff}
.upload-zone{border:2px dashed var(--border);border-radius:8px;padding:28px;text-align:center;cursor:pointer;transition:all .2s;position:relative}
.upload-zone:hover{border-color:var(--primary);background:rgba(108,92,231,0.05)}
.upload-zone.has-file{border-color:var(--green);background:rgba(0,184,148,0.05);border-style:solid}
.upload-zone .uz-icon{font-size:32px;margin-bottom:8px}
.upload-zone .uz-text{color:var(--text2);font-size:13px}
.upload-zone .uz-hint{color:var(--text2);font-size:11px;margin-top:4px;opacity:0.7}
.upload-zone .uz-filename{color:var(--green);font-weight:500;font-size:13px}
.audio-preview{margin-top:12px;display:flex;align-items:center;gap:8px}
.audio-preview audio{flex:1;height:32px}
.clear-btn{background:var(--surface2);border:1px solid var(--border);color:var(--text2);padding:4px 10px;border-radius:6px;cursor:pointer;font-size:12px}
.clear-btn:hover{border-color:var(--red);color:var(--red)}
.source-section{margin-top:14px;padding-top:14px;border-top:1px solid var(--surface2)}
.source-row{display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap}
.source-row label{font-size:12px;color:var(--text2);white-space:nowrap}
.source-select{flex:1;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px;min-width:120px}
.save-source-row{display:flex;gap:6px}
.save-source-row input{flex:1;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px}
.save-source-row button{background:var(--primary);border:none;color:#fff;padding:6px 12px;border-radius:6px;cursor:pointer;font-size:12px;white-space:nowrap}
.source-list{margin-top:8px;max-height:160px;overflow-y:auto}
.source-item{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;background:var(--surface2);border-radius:6px;margin-bottom:4px;font-size:12px;cursor:pointer;transition:background .15s;border:1px solid transparent}
.source-item:hover{background:var(--surface3)}
.source-item.active{border-color:var(--primary);background:rgba(108,92,231,0.1)}
.source-item .s-name{font-weight:500}
.source-item .s-actions{display:flex;gap:4px}
.source-item .s-actions button{background:var(--surface3);border:none;color:var(--text);padding:2px 6px;border-radius:4px;cursor:pointer;font-size:11px}
.text-area{width:100%;min-height:140px;background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:12px;color:var(--text);font-size:14px;resize:vertical;font-family:inherit;line-height:1.7}
.text-area:focus{outline:none;border-color:var(--primary)}
.text-stats{display:flex;justify-content:space-between;margin-top:8px;font-size:12px;color:var(--text2)}
.docx-actions{display:flex;gap:8px;margin-top:10px;align-items:center;flex-wrap:wrap}
.docx-btn{display:flex;align-items:center;gap:6px;padding:7px 14px;border-radius:6px;font-size:13px;cursor:pointer;border:1px solid var(--border);background:var(--surface2);color:var(--text);transition:background .2s}
.docx-btn:hover{background:var(--surface3)}
.docx-info{font-size:12px;color:var(--text2)}
.text-card{position:relative}
.docx-drop-overlay{position:absolute;top:0;left:0;right:0;bottom:0;background:rgba(108,92,231,0.12);border:2px dashed var(--primary);border-radius:12px;display:flex;align-items:center;justify-content:center;z-index:10;pointer-events:none;opacity:0;transition:opacity .2s}
.docx-drop-overlay.active{opacity:1}
.docx-drop-overlay p{color:var(--primary);font-size:15px;font-weight:600;padding:20px}
.gen-btn{width:100%;padding:14px;background:var(--primary);color:#fff;border:none;border-radius:8px;font-size:16px;font-weight:600;cursor:pointer;transition:all .2s;display:flex;align-items:center;justify-content:center;gap:8px}
.gen-btn:hover{background:var(--primary-hover)}
.gen-btn:active{opacity:0.9}
.gen-btn:disabled{opacity:0.5;cursor:not-allowed;transform:none}
.gen-btn.nv-active{background:var(--nv-color)}
.gen-btn.idx-active{background:var(--idx-color)}
.cancel-btn{width:100%;padding:10px;background:var(--surface2);border:1px solid var(--border);color:var(--text2);border-radius:8px;font-size:13px;cursor:pointer;margin-top:8px;transition:all .2s}
.cancel-btn:hover{border-color:var(--red);color:var(--red)}
.progress-bar{width:100%;height:6px;background:var(--surface3);border-radius:3px;margin-top:12px;overflow:hidden;display:none}
.progress-bar.active{display:block}
.progress-fill{height:100%;background:linear-gradient(90deg,var(--primary),var(--blue));border-radius:3px;transition:width .3s}
.elapsed{font-size:13px;color:var(--text2);margin-top:8px;text-align:center}
.seg-table{width:100%;border-collapse:collapse;margin-top:12px;font-size:12px}
.seg-table th{text-align:left;padding:6px 10px;border-bottom:1px solid var(--border);color:var(--text2);font-weight:500;font-size:11px}
.seg-table td{padding:6px 10px;border-bottom:1px solid var(--surface2)}
.seg-table .seg-text{max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.seg-table .seg-status{display:flex;align-items:center;gap:5px}
.seg-table .sd{width:8px;height:8px;border-radius:50%;flex-shrink:0}
.seg-table .sd.pending{background:var(--text2)}
.seg-table .sd.cloning{background:var(--orange)}
.seg-table .sd.submitting{background:var(--orange)}
.seg-table .sd.processing{background:var(--blue)}
.seg-table .sd.done{background:var(--green)}
.seg-table .sd.error{background:var(--red)}
.seg-table .sd.cancelled{background:var(--text2);opacity:0.4}
.result-section{display:none}
.result-section.active{display:block}
.result-audio{width:100%;margin-top:12px}
.dl-btns{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap}
.dl-btn{padding:9px 18px;border-radius:8px;font-size:13px;cursor:pointer;border:1px solid var(--border);background:var(--surface2);color:var(--text);transition:all .2s;display:flex;align-items:center;gap:6px}
.dl-btn:hover{background:var(--surface3)}
.dl-btn.primary{background:var(--primary);border-color:var(--primary);color:#fff}
.dl-btn.primary:hover{background:var(--primary-hover)}
.settings-panel{position:fixed;top:0;right:0;width:420px;max-width:92vw;height:100vh;background:var(--surface);border-left:1px solid var(--border);z-index:200;transform:translateX(105%);transition:transform .25s;display:flex;flex-direction:column;overflow:hidden}
.settings-panel.open{right:0;transform:translateX(0)}
.settings-overlay{position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:199;display:none}
.settings-overlay.open{display:block}
.settings-header{display:flex;justify-content:space-between;align-items:center;padding:14px 20px;border-bottom:1px solid var(--border);background:var(--surface);flex-shrink:0;position:sticky;top:0;z-index:10}
.settings-body{flex:1;overflow-y:auto;padding:16px 20px;-webkit-overflow-scrolling:touch}
.settings-header h2{font-size:18px;font-weight:600}
.close-btn{background:none;border:none;color:var(--text2);font-size:22px;cursor:pointer;padding:4px}
.close-btn:hover{color:var(--text)}
.settings-group{margin-bottom:20px}
.settings-group h3{font-size:13px;font-weight:600;color:var(--text2);margin-bottom:10px;text-transform:uppercase;letter-spacing:0.5px}
.s-item{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--surface2)}
.s-item label{font-size:13px;color:var(--text)}
.s-item input[type="number"],.s-item input[type="text"],.s-item select{background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:5px 8px;border-radius:4px;font-size:13px;width:130px}
.s-item select{cursor:pointer}
.s-item .wide{width:220px}
.ie-btns{display:flex;gap:8px;margin-top:12px}
.ie-btns button{flex:1;padding:9px;border-radius:6px;border:1px solid var(--border);background:var(--surface2);color:var(--text);cursor:pointer;font-size:13px;transition:all .2s}
.ie-btns button:hover{background:var(--surface3)}
.readme-btn{width:100%;padding:10px;background:var(--surface2);border:1px solid var(--border);color:var(--text2);border-radius:8px;cursor:pointer;font-size:13px;transition:all .2s;text-align:center;margin-top:12px}
.readme-btn:hover{background:var(--surface3);color:var(--text)}
.modal-overlay{position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.6);z-index:500;display:none;align-items:center;justify-content:center}
.modal-overlay.open{display:flex}
.modal-content{background:var(--surface);border:1px solid var(--border);border-radius:12px;width:90%;max-width:700px;max-height:80vh;overflow-y:auto;padding:24px;position:relative}
.modal-content h2{font-size:18px;font-weight:600;margin-bottom:16px;color:var(--primary)}
.modal-content h3{font-size:15px;font-weight:600;margin-top:16px;margin-bottom:8px;color:var(--text)}
.modal-content p,.modal-content li{font-size:13px;line-height:1.7;color:var(--text)}
.modal-content ul{padding-left:20px;margin-bottom:12px}
.modal-content code{background:var(--surface2);padding:1px 5px;border-radius:3px;font-size:12px;color:var(--orange)}
.modal-close{position:absolute;top:12px;right:16px;background:none;border:none;color:var(--text2);font-size:22px;cursor:pointer}
.modal-close:hover{color:var(--text)}
.history-list{max-height:65vh;overflow-y:auto}
.history-item{background:var(--surface2);border-radius:8px;padding:12px;margin-bottom:8px}
.history-item .hi-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
.history-item .hi-text{font-size:14px;font-weight:500}
.history-item .hi-date{font-size:11px;color:var(--text2)}
.history-item .hi-detail{font-size:12px;color:var(--text2);line-height:1.5;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.toast{position:fixed;bottom:20px;left:20px;right:auto;padding:10px 16px;border-radius:8px;font-size:12px;z-index:600;transform:translateX(-130%);transition:transform .25s;max-width:360px;box-shadow:0 4px 12px rgba(0,0,0,0.35)}
.toast.show{transform:translateX(0)}
.toast.success{background:var(--green);color:#000}
.toast.error{background:var(--red);color:#fff}
.toast.info{background:var(--blue);color:#000}
.spinner{width:16px;height:16px;border:2px solid rgba(255,255,255,0.3);border-top-color:#fff;border-radius:50%;animation:spin .6s linear infinite;display:inline-block;vertical-align:middle}
@keyframes spin{to{transform:rotate(360deg)}}
.changelog-version{font-weight:600;color:var(--primary);margin-top:14px;margin-bottom:4px;font-size:14px}
.changelog-date{font-size:11px;color:var(--text2);margin-left:8px}
.clone-status{margin-top:8px;padding:8px 12px;background:var(--surface2);border-radius:6px;font-size:12px;color:var(--text2);display:none}
.clone-status.active{display:block}

.engine-btn.active-kk{background:var(--kk-color);color:#fff}
.engine-badge.kk{background:var(--kk-color);color:#fff}
.gen-btn.kk-active{background:var(--kk-color)}
.kk-cfg-card{display:none}.kk-cfg-card.visible{display:block}
.kk-info-box{background:var(--bg);border-radius:8px;padding:14px;margin-bottom:12px;border:1px solid var(--border);font-size:.85rem;color:var(--text2);line-height:1.8}
.kk-info-box b{color:var(--text)}.kk-info-box code{background:var(--surface2);padding:1px 6px;border-radius:4px;font-size:.8rem;color:var(--orange)}
.kk-conn-status{display:inline-flex;align-items:center;gap:6px;font-size:.85rem;font-weight:500;padding:4px 12px;border-radius:6px}
.kk-conn-status.ok{background:rgba(0,184,148,.15);color:var(--green)}.kk-conn-status.fail{background:rgba(225,112,85,.15);color:var(--red)}.kk-conn-status.pen{background:rgba(253,203,110,.15);color:var(--orange)}
.kk-conn-dot{width:8px;height:8px;border-radius:50%;display:inline-block}
.kk-conn-status.ok .kk-conn-dot{background:var(--green)}.kk-conn-status.fail .kk-conn-dot{background:var(--red)}.kk-conn-status.pen .kk-conn-dot{background:var(--orange)}
.kk-models{display:flex;gap:8px;margin-top:8px}
.kk-model{flex:1;padding:10px 12px;border-radius:8px;border:2px solid var(--border);background:var(--bg);color:var(--text);cursor:pointer;text-align:center;transition:all .2s;font-size:.85rem}
.kk-model:hover{border-color:var(--kk-color)}.kk-model.sel{border-color:var(--kk-color);background:rgba(16,185,129,.15)}
.kk-model .mn{font-weight:600;display:block}.kk-model .md{font-size:.75rem;color:var(--text2);margin-top:2px}.kk-model .mc{font-size:.7rem;color:var(--orange);margin-top:4px}
.kk-params{background:var(--bg);border-radius:8px;padding:14px;margin-top:12px;border:1px solid var(--border)}
.kk-params .pt{font-size:.9rem;font-weight:600;margin-bottom:10px;display:flex;align-items:center;gap:6px}
.kk-param-row{display:flex;align-items:center;gap:10px;margin-bottom:8px;flex-wrap:wrap}
.kk-param-row label{min-width:70px;margin-bottom:0;font-size:.85rem;flex-shrink:0}
.kk-param-row input[type=range]{flex:1;min-width:120px;accent-color:var(--kk-color);height:6px}
.kk-param-row .pv{min-width:40px;text-align:right;font-size:.85rem;color:var(--kk-color);font-weight:600;font-family:monospace}
.kk-param-row select{background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:4px 8px;color:var(--text);font-size:.85rem}
.kk-param-row select:focus{outline:none;border-color:var(--kk-color)}
.kk-param-hint{font-size:.75rem;color:var(--text2);margin-left:8px}
.kk-pro-only{opacity:.4;pointer-events:none;transition:opacity .3s}
.kk-pro-only.active{opacity:1;pointer-events:auto}
.kk-quota{background:var(--bg);border-radius:8px;padding:12px 16px;margin-top:12px;border:1px solid var(--border)}
.kk-qbg{height:6px;background:var(--surface3);border-radius:3px;overflow:hidden;margin-top:8px}
.kk-qb{height:100%;border-radius:3px;transition:width .5s}
.kk-qb.g{background:linear-gradient(to right,#34d399,#22c55e)}.kk-qb.y{background:linear-gradient(to right,#fbbf24,#f59e0b)}.kk-qb.r{background:linear-gradient(to right,#f87171,#ef4444)}
.kk-qt{font-size:.8rem;color:var(--text2);margin-top:6px;display:flex;justify-content:space-between}
.cf-panel{border:2px solid var(--orange)!important;background:linear-gradient(135deg,rgba(253,203,110,.05),var(--surface))!important}
.cf-step{display:flex;gap:12px;align-items:flex-start;margin:10px 0;padding:10px;background:var(--bg);border-radius:8px}
.cf-num{min-width:28px;height:28px;border-radius:50%;background:var(--orange);color:white;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:.85rem;flex-shrink:0}
.cf-body{flex:1}.cf-body p{margin:2px 0;font-size:.88rem}.cf-body a{color:var(--kk-color);word-break:break-all}
.cf-url-box{background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:8px 12px;margin:8px 0;word-break:break-all;font-family:'Courier New',monospace;font-size:.82rem;color:var(--kk-color)}
.cf-actions{display:flex;gap:8px;margin-top:16px;flex-wrap:wrap}
.iframe-wrap{margin-top:16px;border:1px solid var(--border);border-radius:8px;overflow:hidden;background:white;position:relative}
.iframe-wrap iframe{width:100%;height:420px;border:none}
.iframe-overlay{position:absolute;top:0;left:0;right:0;bottom:0;background:rgba(15,15,15,.8);display:flex;align-items:center;justify-content:center;z-index:10}
.iframe-overlay .inner{text-align:center;color:var(--text)}
.iframe-overlay .inner p{margin:8px 0;font-size:.9rem}
.log-console{max-height:400px;overflow-y:auto;background:var(--bg);border-radius:8px;padding:12px;font-family:'Courier New',monospace;font-size:.78rem;line-height:1.5;margin-top:12px}
.log-entry{padding:2px 0;word-break:break-all}.log-entry.i{color:var(--text2)}.log-entry.s{color:var(--green)}.log-entry.e{color:var(--red)}.log-entry.w{color:var(--orange)}

/* Speaker Assignment Styles */
.speaker-card.visible{display:block}
.speaker-warning{background:rgba(253,203,110,0.1);border:1px solid var(--orange);border-radius:8px;padding:12px 16px;margin-bottom:14px;display:flex;align-items:flex-start;gap:10px;font-size:13px;color:var(--orange)}
.speaker-warning .sw-icon{font-size:18px;flex-shrink:0;margin-top:1px}
.speaker-warning .sw-text{flex:1;line-height:1.6}
.speaker-warning .sw-text b{color:#fff}
.speaker-warning .sw-actions{display:flex;gap:6px;margin-top:6px}
.speaker-warning .sw-actions button{padding:4px 12px;border-radius:6px;border:1px solid var(--orange);background:transparent;color:var(--orange);cursor:pointer;font-size:12px;transition:all .2s}
.speaker-warning .sw-actions button:hover{background:var(--orange);color:#000}
.speaker-list{display:flex;flex-direction:column;gap:10px}
.speaker-row{display:flex;align-items:center;gap:12px;padding:12px;background:var(--bg);border-radius:8px;border:1px solid var(--border)}
.speaker-row .sp-color{width:12px;height:12px;border-radius:50%;flex-shrink:0}
.speaker-row .sp-name{font-weight:600;font-size:14px;min-width:60px;flex-shrink:0}
.speaker-row .sp-stats{font-size:11px;color:var(--text2);margin-left:4px}
.speaker-row .sp-select{flex:1;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 10px;border-radius:6px;font-size:13px;min-width:140px}
.speaker-row .sp-upload{display:flex;align-items:center;gap:6px}
.speaker-row .sp-upload-btn{background:var(--primary);border:none;color:#fff;padding:6px 12px;border-radius:6px;cursor:pointer;font-size:12px;white-space:nowrap;transition:all .2s}
.speaker-row .sp-upload-btn:hover{background:var(--primary-hover)}
.speaker-row .sp-upload-filename{font-size:11px;color:var(--green);max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sp-preview{font-size:11px;color:var(--text2);margin-left:4px}
.seg-speaker{display:inline-block;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:600;margin-right:4px}
.seg-speaker.sp0{background:rgba(108,92,231,0.3);color:#a29bfe}
.seg-speaker.sp1{background:rgba(0,184,148,0.3);color:#55efc4}
.seg-speaker.sp2{background:rgba(116,185,255,0.3);color:#74b9ff}
.seg-speaker.sp3{background:rgba(253,203,110,0.3);color:#fdcb6e}
.seg-speaker.sp4{background:rgba(225,112,85,0.3);color:#e17055}
.speaker-pattern-row{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.speaker-pattern-row input{flex:1;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:5px 8px;border-radius:4px;font-size:12px;font-family:monospace}
.speaker-pattern-row .sp-del{background:none;border:none;color:var(--red);cursor:pointer;font-size:16px;padding:2px 6px}
.speaker-pattern-row .sp-del:hover{opacity:0.7}

.settings-tabs{display:flex;gap:4px;margin-bottom:16px;border-bottom:1px solid var(--border)}
.st-tab{flex:1;padding:10px 6px;background:none;border:none;border-bottom:2px solid transparent;color:var(--text2);font-size:13px;cursor:pointer;transition:all .2s}
.st-tab:hover{color:var(--text)}
.st-tab.active{color:var(--primary);border-bottom-color:var(--primary);font-weight:600}
.rule-row{display:flex;gap:6px;align-items:center;padding:6px 0;border-bottom:1px solid var(--surface2);font-size:12px}
.rule-row .rr-name{min-width:82px;color:var(--text);flex-shrink:0}
.rule-row .rr-pat{flex:1;font-family:monospace;color:var(--orange);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:96px}
.rule-row .rr-type{font-size:10px;background:var(--surface2);padding:2px 6px;border-radius:3px;color:var(--text2);flex-shrink:0}
.rule-row .rr-on{flex-shrink:0;cursor:pointer}
.rule-row .rr-del{background:none;border:none;color:var(--red);cursor:pointer;font-size:14px;padding:0 4px;flex-shrink:0}
.ic{width:1em;height:1em;display:inline-block;vertical-align:-0.12em;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}.ic.sm{width:12px;height:12px}.rule-row .rr-name,.rule-row .rr-pat{cursor:pointer}.rule-row .rr-name:hover,.rule-row .rr-pat:hover{color:var(--primary)}.rule-row .rr-edit{width:100%;background:var(--surface2);border:1px solid var(--primary);color:var(--text);padding:3px 6px;border-radius:4px;font-size:12px;font-family:inherit}.rule-row .rr-edit.mono{font-family:monospace}.rule-row .rr-warn{font-size:10px;color:var(--orange);flex-shrink:0}.rule-edit-wrap{display:flex;flex-direction:column;gap:4px;flex:1}.rule-edit-row{display:flex;gap:4px;align-items:center}.rule-hint{font-size:11px;color:var(--text2)}.panel-footer{margin-top:20px;padding-top:12px;border-top:1px solid var(--border)}
@media(max-width:640px){.main{padding:12px}.header{padding:8px 12px;flex-wrap:wrap;gap:8px}.settings-panel{width:100%}.card{padding:14px}.modal-content{width:95%;padding:16px}.speaker-row{flex-wrap:wrap}.speaker-row .sp-name{min-width:50px}}

/* v2.27.0 Classic Windows Wizard, Diff Highlight, Subtle Speaker Palette & Audition Bar */
.wizard-stepper{display:flex;flex-direction:row;flex-wrap:nowrap;gap:6px;margin-bottom:12px;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:6px}
.wizard-step-tab{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;padding:8px 10px;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--text2);cursor:pointer;font-size:13px;font-weight:500;font-family:inherit;transition:all .15s}
.wizard-step-tab:hover{background:var(--surface2);color:var(--text)}
.wizard-step-tab.active{background:rgba(108,92,231,0.16);border-color:var(--primary);color:var(--text);font-weight:600}
.wizard-step-tab.done{color:var(--green)}
.wizard-step-num{width:20px;height:20px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;background:var(--surface2);border:1px solid var(--border);flex-shrink:0}
.wizard-step-tab.active .wizard-step-num{background:var(--primary);border-color:var(--primary);color:#fff}
.wizard-step-tab.done .wizard-step-num{background:rgba(0,184,148,0.2);border-color:var(--green);color:var(--green)}
.wizard-panel{display:none}
.wizard-panel.active{display:block}
.wizard-footer{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px solid var(--border)}
.wizard-footer-right{display:flex;align-items:center;gap:8px;margin-left:auto;flex-wrap:wrap}
.limit-pill{display:inline-flex;align-items:center;padding:2px 8px;border-radius:4px;background:rgba(108,92,231,0.14);border:1px solid rgba(108,92,231,0.35);color:#c4bcff;font-size:11px}
.mix-bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:8px 10px;background:var(--surface2);border:1px solid var(--border);border-radius:6px;margin-bottom:10px;font-size:12px}
.mix-item{display:inline-flex;align-items:center;gap:6px;color:var(--text2);white-space:nowrap}
.mix-item input[type="range"]{width:84px;accent-color:var(--primary)}
.mix-item input[type="number"]{width:64px;background:var(--bg);border:1px solid var(--border);color:var(--text);padding:3px 6px;border-radius:4px;font-size:12px}
.preview-seg-list{display:flex;flex-direction:column;gap:10px;max-height:560px;overflow-y:auto;padding-right:4px}
.preview-seg-card{background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:10px 12px}
.preview-seg-card.auditioned{border-color:rgba(0,184,148,0.55);background:rgba(0,184,148,0.04)}
.preview-seg-card.over-limit{border-color:var(--red)}
.preview-seg-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.preview-seg-left{display:flex;align-items:center;gap:6px;font-size:12px}
.preview-seg-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.preview-diff-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
@media (max-width:760px){.preview-diff-grid{grid-template-columns:1fr}}
.preview-col-label{font-size:11px;color:var(--text2);margin-bottom:4px;display:flex;justify-content:space-between}
.preview-box{background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:7px 9px;font-size:12px;line-height:1.55;white-space:pre-wrap;word-break:break-word;min-height:60px}
.preview-sub-view{cursor:text}
.preview-sub-view:hover{border-color:var(--primary)}
.preview-edit-area{width:100%;min-height:60px;background:var(--bg);border:1px solid var(--primary);color:var(--text);padding:7px 9px;border-radius:6px;font-size:12px;line-height:1.55;font-family:inherit;resize:vertical}
.diff-hl{color:#ff4757 !important;background:rgba(255,71,87,0.16);border-radius:2px;padding:0 1px;font-weight:600}
.sp-text-0{color:#cdd7e8}
.sp-text-1{color:#c5dcd3}
.sp-text-2{color:#dfd5c6}
.sp-text-3{color:#d5cbe2}
.sp-text-4{color:#c8dbe2}
.preview-char-badge{font-size:11px;padding:1px 6px;border-radius:4px;background:rgba(255,255,255,0.06);color:var(--text2)}
.preview-char-badge.warn{background:rgba(253,203,110,0.18);color:var(--orange)}
.preview-char-badge.over{background:rgba(214,48,49,0.2);color:#ff7675;font-weight:600}
.audition-btn{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:5px;border:1px solid var(--border);background:var(--surface);color:var(--text);cursor:pointer;font-size:11px;font-family:inherit}
.audition-btn:hover:not(:disabled){border-color:var(--primary);color:#fff;background:rgba(108,92,231,0.22)}
.audition-btn:disabled{opacity:0.55;cursor:not-allowed}
.audition-btn.ready{border-color:var(--green);color:var(--green);background:rgba(0,184,148,0.12)}
.audition-btn.danger{border-color:rgba(214,48,49,0.4);color:#ff7675}

/* v2.29.0 Unified UI Styles */
.wizard-footer{position:static!important;display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border)}
.wizard-step-tab.locked,.wizard-step-tab:disabled{opacity:.42;cursor:not-allowed!important;pointer-events:auto}
.wizard-step-tab.locked:hover{border-color:var(--border);color:var(--text2);background:var(--surface)}
.gen-btn:disabled,.dl-btn:disabled{opacity:.45;cursor:not-allowed!important;filter:grayscale(.6)}
.media-opt-row{padding:8px 0;border-bottom:1px solid rgba(255,255,255,.06);display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:38px}
.media-opt-row:last-child{border-bottom:none}
.media-opt-toggle{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;cursor:pointer;user-select:none;min-width:118px}
.media-opt-inline{display:inline-flex;align-items:center;gap:6px;flex:1;flex-wrap:wrap;min-width:220px}
.media-opt-inline select{flex:1;min-width:140px;max-width:260px;background:var(--bg);border:1px solid var(--border);color:var(--text);padding:5px 8px;border-radius:6px;font-size:12px}
.media-manage-link{background:none;border:none;color:var(--blue);font-size:12px;cursor:pointer;padding:2px 4px;margin-left:auto;white-space:nowrap}
.media-manage-link:hover{text-decoration:underline}
.sub-tabs{display:flex;gap:6px;margin-bottom:14px;border-bottom:1px solid var(--border);padding-bottom:8px}
.sub-tab-btn{padding:6px 12px;border-radius:6px;border:1px solid var(--border);background:var(--surface2);color:var(--text2);cursor:pointer;font-size:12px;font-weight:600;transition:all .15s}
.sub-tab-btn:hover{color:var(--text);border-color:var(--primary)}
.sub-tab-btn.active{background:var(--primary);color:#fff;border-color:var(--primary)}
.sub-tabs.compact{margin-bottom:10px;padding-bottom:6px;gap:4px}
.sub-tabs.compact .sub-tab-btn{padding:4px 10px;font-size:11px}
.rule-card{background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:10px;margin-bottom:8px}
.rule-card-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px}
.rule-card-head input[type=text]{flex:1;min-width:110px;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:4px 8px;border-radius:5px;font-size:12px;font-weight:600}
.rule-card-head select{background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:4px 6px;border-radius:5px;font-size:11px}
.rule-pair-row{display:flex;align-items:center;gap:6px;margin-top:5px}
.rule-pair-row input{flex:1;min-width:80px;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:4px 7px;border-radius:5px;font-size:11px;font-family:monospace}
.rule-pair-arrow{color:var(--text2);font-size:11px;flex-shrink:0}
.rules-json-editor{width:100%;min-height:280px;background:var(--bg);border:1px solid var(--border);color:#dfe6e9;padding:10px;border-radius:8px;font-size:11.5px;font-family:monospace;line-height:1.5;resize:vertical}
.page-cfg-footer{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-top:12px;margin-top:12px;border-top:1px solid var(--border);font-size:12px;color:var(--text2)}
.page-cfg-footer button{padding:4px 10px;border-radius:6px;border:1px solid var(--border);background:var(--surface2);color:var(--text);cursor:pointer;font-size:11px}
.page-cfg-footer button:hover{border-color:var(--primary)}
.page-cfg-footer button.danger{color:var(--orange)}
.step2-media-bar{background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:10px 12px;margin-bottom:10px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px}
.step2-media-bar.outro{margin-top:10px;margin-bottom:0}
.step2-media-tag{font-weight:600;color:var(--blue);white-space:nowrap}
.console-toolbar{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.console-toolbar .dl-btn{margin:0;padding:4px 10px;font-size:11px}
#stabConsole .log-console{height:calc(100vh - 140px);min-height:300px;max-height:none;background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:10px;overflow-y:auto;font-family:monospace;font-size:11.5px;line-height:1.55}
.nav-logo{width:20px;height:20px;color:#74b9ff;flex-shrink:0}
.header-left.offline .nav-logo{color:var(--orange)}
.header-stats{display:inline-flex;align-items:center;gap:10px;font-size:11.5px;font-weight:400;color:var(--text2);margin-left:8px}
.header-stats b{color:var(--text);font-weight:600}
.media-note-text{font-size:11px;color:var(--text2);margin-left:6px;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style>
</head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true"><defs>
<symbol id="i-logo" viewBox="0 0 24 24"><path d="M2 12h3l2.2-6.5L10.4 19l3.2-12 2.4 8.5L18.2 12H22"/></symbol>
<symbol id="i-gear" viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></symbol>
<symbol id="i-history" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></symbol>
<symbol id="i-book" viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></symbol>
<symbol id="i-mic" viewBox="0 0 24 24"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8"/></symbol>
<symbol id="i-music" viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></symbol>
<symbol id="i-term" viewBox="0 0 24 24"><path d="M4 17l6-6-6-6M12 19h8"/></symbol>
<symbol id="i-file" viewBox="0 0 24 24"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M13 2v7h7"/></symbol>
<symbol id="i-filetext" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/></symbol>
<symbol id="i-upload" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></symbol>
<symbol id="i-download" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></symbol>
<symbol id="i-zap" viewBox="0 0 24 24"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></symbol>
<symbol id="i-warn" viewBox="0 0 24 24"><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></symbol>
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></symbol>
<symbol id="i-refresh" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></symbol>
<symbol id="i-wrench" viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></symbol>
<symbol id="i-folder" viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></symbol>
<symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></symbol>
<symbol id="i-x" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></symbol>
<symbol id="i-play" viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></symbol>
<symbol id="i-pause" viewBox="0 0 24 24"><path d="M9 5v14M15 5v14"/></symbol>
<symbol id="i-stop" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></symbol>
<symbol id="i-pen" viewBox="0 0 24 24"><path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></symbol>
<symbol id="i-spark" viewBox="0 0 24 24"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></symbol>
  <symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></symbol>
<symbol id="i-clip" viewBox="0 0 24 24"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/></symbol>
</defs></svg>

<div class="header">
  <div class="header-left" id="navTitleWrap">
    <svg class="ic nav-logo" aria-hidden="true"><use href="#i-logo"></use></svg>
    <h1 id="navTitle">TTS语音实验室</h1>
  </div>
  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
    <button class="hdr-btn" id="btnNavAccount" onclick="openAccountSettings()" title="切换或登录 NiceVoice 账号"><svg class="ic" aria-hidden="true"><use href="#i-user"></use></svg> <span id="navAccountLabel">游客模式</span></button>
    <button class="hdr-btn" id="btnNavConsole" onclick="openSidePanel('console')"><svg class="ic" aria-hidden="true"><use href="#i-term"></use></svg> 控制台</button>
    <button class="hdr-btn" id="btnNavHistory" onclick="openSidePanel('history')"><svg class="ic" aria-hidden="true"><use href="#i-history"></use></svg> 历史</button>
    <button class="hdr-btn" id="btnNavSettings" onclick="openSidePanel('settings')"><svg class="ic" aria-hidden="true"><use href="#i-gear"></use></svg> 设置</button>
    <button class="hdr-btn" id="btnNavAbout" onclick="openSidePanel('about')"><svg class="ic" aria-hidden="true"><use href="#i-info"></use></svg> v3.1.4</button>
  </div>
</div>

<div class="main">
  <div class="main-grid">
  <div class="main-content">
  <div class="wizard-stepper" id="wizardStepper">
    <button type="button" class="wizard-step-tab active" id="stepTab1" onclick="goToStep(1)">
      <span class="wizard-step-num">1</span><span>文案与音色</span>
    </button>
    <button type="button" class="wizard-step-tab" id="stepTab2" onclick="goToStep(2)">
      <span class="wizard-step-num">2</span><span>分段预览</span>
    </button>
    <button type="button" class="wizard-step-tab" id="stepTab3" onclick="goToStep(3)">
      <span class="wizard-step-num">3</span><span>合成导出</span>
    </button>
  </div>

  <div id="guestLoginBanner" class="guest-banner" style="display:none">
    <div>当前为游客体验模式（每日仅约 7 次免费配音额度）。点击右侧用常用邮箱收一次验证码即可自动注册并登录——<strong>一次设定，本机浏览器长期生效</strong>，且支持多账号管理与 JSON 跨设备导入导出。</div>
    <div class="gb-actions">
      <button type="button" class="gb-btn" onclick="openAccountSettings()">立即登录 / 注册</button>
      <button type="button" class="gb-close" onclick="dismissGuestLoginBanner()" title="本会话隐藏">&times;</button>
    </div>
  </div>

  <!-- STEP 1 -->
  <div class="wizard-panel active" id="step1Panel">
    <div class="card text-card" id="textCard">
      <div class="card-title" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
        <span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="icon"><svg class="ic" aria-hidden="true"><use href="#i-filetext"></use></svg></span>
          <span>合成文本</span>
          <span class="header-stats">
            <span>字数 <b id="charCount">0</b></span>
            <span>行数 <b id="lineCount">0</b></span>
            <span>预计分段 <b id="segCount">0</b></span>
          </span>
        </span>
        <span style="display:inline-flex;align-items:center;gap:8px">
          <span class="docx-info" id="docxInfo"></span>
          <button class="docx-btn" id="btnUploadDoc" onclick="document.getElementById('docxFileInput').click()" style="margin:0"><svg class="ic" aria-hidden="true"><use href="#i-file"></use></svg> 上传文档</button>
        </span>
      </div>
      <div class="docx-drop-overlay" id="docxDropOverlay"><p><svg class="ic" aria-hidden="true"><use href="#i-file"></use></svg> 释放 Word / Markdown / TXT 文档读取纯文本</p></div>
      <textarea class="text-area" id="textInput" placeholder="输入文本或拖入 Word / MD / TXT 文档；多角色使用「姓名：台词」格式" oninput="onScriptTextInput()"></textarea>
      <input type="file" id="docxFileInput" accept=".docx,.md,.markdown,.txt" style="display:none" onchange="handleDocxUpload(event)">
    </div>

    <div class="card speaker-card" id="speakerCard">
      <div class="card-title" style="justify-content:space-between">
        <span style="display:inline-flex;align-items:center;gap:6px"><span class="icon"><svg class="ic" aria-hidden="true"><use href="#i-mic"></use></svg></span> 说话人分配 <span style="font-size:11px;color:var(--text2)" id="speakerModeLabel"></span></span>
        <button class="dl-btn" onclick="openMediaManager('voice')" style="padding:4px 10px;font-size:11px;margin:0"><svg class="ic" aria-hidden="true"><use href="#i-gear"></use></svg> 新增/管理音源</button>
      </div>
      <div class="speaker-warning" id="speakerWarning" style="display:none">
        <span class="sw-icon"><svg class="ic" aria-hidden="true"><use href="#i-warn"></use></svg></span>
        <div class="sw-text" id="speakerWarningText"></div>
      </div>
      <div class="speaker-list" id="speakerList"></div>
    </div>

    <div class="card" id="mediaOptionsCard">
      <div class="media-opt-row">
        <label class="media-opt-toggle"><input type="checkbox" id="cfgBgmEnabled" onchange="onMediaToggleChange('bgm')"> 启用背景音乐</label>
        <div class="media-opt-inline" id="bgmConfigBody" style="display:none">
          <select id="step1BgmSelect" onchange="onStep1MediaSelect('bgm', this.value)"></select>
          <button class="dl-btn" id="btnStep1PreviewBgm" onclick="previewSelectedMedia('bgm', this)" style="margin:0;padding:4px 10px;font-size:12px"><svg class="ic" aria-hidden="true"><use href="#i-play"></use></svg> 试听</button>
          <button class="media-manage-link" onclick="openMediaManager('bgm')">新增/管理BGM</button>
        </div>
      </div>

      <div class="media-opt-row">
        <label class="media-opt-toggle"><input type="checkbox" id="cfgIntroEnabled" onchange="onMediaToggleChange('intro')"> 启用片头</label>
        <div class="media-opt-inline" id="introConfigBody" style="display:none">
          <select id="step1IntroSelect" onchange="onStep1MediaSelect('intro', this.value)"></select>
          <button class="dl-btn" id="btnStep1PreviewIntro" onclick="previewSelectedMedia('intro', this)" style="margin:0;padding:4px 10px;font-size:12px"><svg class="ic" aria-hidden="true"><use href="#i-play"></use></svg> 试听</button>
          <button class="media-manage-link" onclick="openMediaManager('intro')">新增/管理片头</button>
        </div>
      </div>

      <div class="media-opt-row">
        <label class="media-opt-toggle"><input type="checkbox" id="cfgOutroEnabled" onchange="onMediaToggleChange('outro')"> 启用片尾</label>
        <div class="media-opt-inline" id="outroConfigBody" style="display:none">
          <select id="step1OutroSelect" onchange="onStep1MediaSelect('outro', this.value)"></select>
          <button class="dl-btn" id="btnStep1PreviewOutro" onclick="previewSelectedMedia('outro', this)" style="margin:0;padding:4px 10px;font-size:12px"><svg class="ic" aria-hidden="true"><use href="#i-play"></use></svg> 试听</button>
          <button class="media-manage-link" onclick="openMediaManager('outro')">新增/管理片尾</button>
        </div>
      </div>
    </div>

    <div class="wizard-footer">
      <span></span>
      <div class="wizard-footer-right">
        <button class="gen-btn nv-active" id="step1NextBtn" onclick="enterStep2Preview()" style="padding:10px 22px;width:auto">
          <span id="step1NextBtnText">下一步 &gt;</span>
        </button>
      </div>
    </div>
  </div>

  <!-- STEP 2 -->
  <div class="wizard-panel" id="step2Panel">
    <div class="card" id="previewCard">
      <div class="card-title" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
        <span style="display:inline-flex;align-items:center;gap:6px"><span class="icon"><svg class="ic" aria-hidden="true"><use href="#i-search"></use></svg></span> 分段预览与试听</span>
        <span style="display:inline-flex;align-items:center;gap:10px;flex-wrap:wrap">
          <span id="step2SummaryText" style="font-size:12px;font-weight:400;color:var(--text2)"></span>
          <span class="limit-pill">单条上限 200 字，默认 <b id="maxCharsBadge">180</b> 字</span>
        </span>
      </div>

      <!-- 1. 片头设置 -->
      <div class="step2-media-bar" id="step2IntroBar" style="display:none">
        <span class="step2-media-tag">片头</span>
        <span id="step2IntroName" style="color:var(--text)"></span>
        <button class="dl-btn" onclick="previewSelectedMedia('intro', this)" style="margin:0;padding:3px 9px;font-size:11px"><svg class="ic" aria-hidden="true"><use href="#i-play"></use></svg> 试听</button>
        <label class="mix-item" style="cursor:pointer;color:var(--text)"><input type="checkbox" id="cfgIntroFadeEnabled" onchange="onIntroOutroFadeChanged('intro')"> 片头淡入淡出</label>
        <label class="mix-item" id="introFadeMsWrap" style="display:none">叠化时长(ms) <input type="number" id="cfgIntroFadeMs" min="0" max="3000" step="100" value="500" onchange="onIntroOutroFadeChanged('intro')"></label>
      </div>

      <!-- 2. BGM 设置 -->
      <div class="mix-bar" id="step2MixBar" style="display:none">
        <span class="step2-media-tag">BGM</span>
        <span id="step2BgmName" style="color:var(--text2);font-size:11px"></span>
        <label class="mix-item" style="color:var(--text);cursor:pointer"><input type="checkbox" id="step2BgmToggle" onchange="onStep2BgmToggle()"> 带 BGM 试听</label>
        <label class="mix-item">人声 <input type="range" id="step2VoiceVol" min="0" max="150" step="5" value="100" oninput="onStep2MixSlider()"><span id="step2VoiceVolVal">100%</span></label>
        <label class="mix-item">BGM <input type="range" id="step2BgmVol" min="0" max="100" step="1" value="35" oninput="onStep2MixSlider()"><span id="step2BgmVolVal">35%</span></label>
        <label class="mix-item">人声衰减 <input type="range" id="step2DuckDepth" min="0" max="100" step="5" value="50" oninput="onStep2MixSlider()"><span id="step2DuckDepthVal">50%</span></label>
        <label class="mix-item">淡入淡出(ms) <input type="number" id="step2FadeMs" min="0" max="3000" step="50" value="300" onchange="onStep2MixSlider()"></label>
        <span id="step2BgmPosHint" style="font-size:11px;color:var(--green);margin-left:auto"></span>
      </div>

      <!-- 3. 分段列表 -->
      <div id="previewBody" class="preview-seg-list"></div>

      <!-- 4. 片尾设置 -->
      <div class="step2-media-bar outro" id="step2OutroBar" style="display:none">
        <span class="step2-media-tag">片尾</span>
        <span id="step2OutroName" style="color:var(--text)"></span>
        <button class="dl-btn" onclick="previewSelectedMedia('outro', this)" style="margin:0;padding:3px 9px;font-size:11px"><svg class="ic" aria-hidden="true"><use href="#i-play"></use></svg> 试听</button>
        <label class="mix-item" style="cursor:pointer;color:var(--text)"><input type="checkbox" id="cfgOutroFadeEnabled" onchange="onIntroOutroFadeChanged('outro')"> 片尾淡入淡出</label>
        <label class="mix-item" id="outroFadeMsWrap" style="display:none">叠化时长(ms) <input type="number" id="cfgOutroFadeMs" min="0" max="3000" step="100" value="500" onchange="onIntroOutroFadeChanged('outro')"></label>
      </div>

      <div class="wizard-footer">
        <button class="dl-btn" onclick="goToStep(1)" style="margin:0">&lt; 上一步</button>
        <div class="wizard-footer-right">
          <button class="dl-btn" id="regenGlmBtn" onclick="enterStep2Preview(true)" style="margin:0">重新预处理</button>
          <button class="gen-btn nv-active" id="applyPreviewBtn" onclick="applyPreviewAndGenerate()" style="padding:10px 22px;width:auto">
            <span id="applyPreviewBtnText">开始合成 &gt;</span>
          </button>
        </div>
      </div>
    </div>
  </div>

  <!-- STEP 3 -->
  <div class="wizard-panel" id="step3Panel">
    <div class="card" id="alternationWarning" style="display:none;border-color:var(--orange);background:rgba(253,203,110,0.05)">
      <div class="card-title" style="color:var(--orange)"><span class="icon"><svg class="ic" aria-hidden="true"><use href="#i-warn"></use></svg></span> 说话人交替异常</div>
      <p style="font-size:12px;color:var(--text2);margin-bottom:10px" id="alternationWarningText"></p>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <button class="dl-btn" id="alternationFixBtn" onclick="autoFixAlternation()" style="background:var(--orange);color:#000;border-color:var(--orange)">自动交替</button>
        <button class="dl-btn" id="alternationDismissBtn" onclick="dismissAlternationWarning()">忽略</button>
      </div>
    </div>

    <div class="card">
      <div style="display:flex;gap:8px;align-items:stretch">
        <button class="gen-btn nv-active" id="generateBtn" onclick="onGenerateClick()" style="flex:1">
          <span id="genBtnText"><svg class="ic" aria-hidden="true"><use href="#i-zap"></use></svg> 开始合成</span>
        </button>
      </div>
      <button class="cancel-btn" id="cancelBtn" onclick="cancelGenerate()" style="display:none"><svg class="ic" aria-hidden="true"><use href="#i-stop"></use></svg> 取消生成</button>
      <div class="progress-bar" id="progressBar"><div class="progress-fill" id="progressFill" style="width:0%"></div></div>
      <div class="elapsed" id="elapsed" style="display:none">已用时: 0s</div>
      <table class="seg-table" id="segTable" style="display:none">
        <thead><tr><th>#</th><th>文本</th><th>状态</th><th>时长</th><th>试听</th></tr></thead>
        <tbody id="segBody"></tbody>
      </table>
    </div>

    <div class="card result-section" id="resultSection">
      <div class="card-title"><span class="icon"><svg class="ic" aria-hidden="true"><use href="#i-music"></use></svg></span> 合成结果</div>
      <audio class="result-audio" id="resultAudio" controls></audio>
      <div class="dl-btns">
        <button class="dl-btn primary" onclick="downloadWav()"><svg class="ic" aria-hidden="true"><use href="#i-download"></use></svg> 下载 WAV（含 BGM）</button>
        <button class="dl-btn" onclick="downloadWavVoiceOnly()"><svg class="ic" aria-hidden="true"><use href="#i-download"></use></svg> 下载 WAV（纯人声）</button>
        <button class="dl-btn" onclick="downloadSrt()"><svg class="ic" aria-hidden="true"><use href="#i-download"></use></svg> 下载 SRT</button>
        <button class="dl-btn" onclick="downloadJianYing()"><svg class="ic" aria-hidden="true"><use href="#i-download"></use></svg> 下载剪映工程</button>
      </div>
    </div>

    <div class="card" id="metadataCard" style="display:none">
      <div class="card-title"><span class="icon"><svg class="ic" aria-hidden="true"><use href="#i-filetext"></use></svg></span> 播客元数据</div>
      <div style="margin-bottom:10px">
        <textarea id="metadataRawNews" rows="5" placeholder="可选：粘贴原始新闻要点" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px;line-height:1.5;resize:vertical;font-family:inherit"></textarea>
      </div>
      <button class="dl-btn primary" id="genMetadataBtn" onclick="generateMetadata()"><svg class="ic" aria-hidden="true"><use href="#i-spark"></use></svg> 生成标题/摘要/标签</button>
      <div style="margin-top:12px;display:none" id="metadataResult">
        <div style="margin-bottom:8px"><label style="font-size:12px;color:var(--text2)">标题</label><input type="text" id="metadataTitle" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:13px"></div>
        <div style="margin-bottom:8px"><label style="font-size:12px;color:var(--text2)">Shownotes</label><textarea id="metadataShownotes" rows="12" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px;line-height:1.5;resize:vertical;font-family:inherit"></textarea></div>
        <div style="margin-bottom:8px"><label style="font-size:12px;color:var(--text2)">Tags</label><input type="text" id="metadataTags" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:13px"></div>
        <button class="dl-btn" onclick="copyMetadata()"><svg class="ic" aria-hidden="true"><use href="#i-clip"></use></svg> 复制全部</button>
      </div>
    </div>

    <div class="wizard-footer">
      <button class="dl-btn" onclick="goToStep(2)" style="margin:0">&lt; 上一步</button>
      <div class="wizard-footer-right">
        <button class="dl-btn" id="btnStartNewGen" onclick="startNewGeneration()" style="margin:0">开始新的生成</button>
      </div>
    </div>
  </div>
  </div>
  </div>
</div>

<!-- Unified Right Side Panel (Console / History / Settings / About) -->
<div class="settings-overlay" id="settingsOverlay" onclick="closeSidePanel()"></div>
<div class="settings-panel" id="settingsPanel">
  <div class="settings-header">
    <h2 id="sidePanelTitle"><svg class="ic" aria-hidden="true"><use href="#i-gear"></use></svg> 设置</h2>
    <button class="close-btn" onclick="closeSidePanel()" title="关闭"><svg class="ic" aria-hidden="true"><use href="#i-x"></use></svg></button>
  </div>
  <div class="settings-body">

  <!-- Console Tab -->
  <div id="stabConsole" style="display:none">
    <div class="console-toolbar">
      <button class="dl-btn" onclick="clearLogs()">清空</button>
      <button class="dl-btn" onclick="exportLogs('session')">导出本次任务</button>
      <button class="dl-btn" onclick="exportLogs('today')">导出今天</button>
      <button class="dl-btn" onclick="exportLogs('all')">导出全部</button>
    </div>
    <div class="log-console" id="logBox"></div>
  </div>

  <!-- Settings Tab (with General | Pronunciation Rules sub-tabs) -->
  <div id="stabSettings" style="display:none">
    <div class="sub-tabs" id="settingsSubTabs">
      <button type="button" class="sub-tab-btn active" id="subTabGeneralBtn" onclick="switchSettingsSubTab('general')">通用</button>
      <button type="button" class="sub-tab-btn" id="subTabAccountsBtn" onclick="switchSettingsSubTab('accounts')">账号</button>
      <button type="button" class="sub-tab-btn" id="subTabRulesBtn" onclick="switchSettingsSubTab('rules')">读音替换规则</button>
    </div>

    <!-- General Sub-Tab -->
    <div id="settingsSubGeneral">
      <div class="settings-group" id="nvSettings">
        <h3>合成参数</h3>
        <div class="s-item"><label>请求间隔 (秒)</label><input type="number" id="cfgNvWait" min="10" max="30" step="1" data-label="请求间隔"></div>
        <div class="s-item"><label>最大字数/段 (免费200/付费1000)</label><input type="number" id="cfgNvMaxChars" min="50" max="1000" data-label="最大字数/段"></div>
        <div class="s-item"><label>最大轮询次数</label><input type="number" id="cfgNvMaxPoll" min="20" max="120" data-label="最大轮询次数"></div>
      </div>

      <div class="settings-group" id="mediaManagerGroup">
        <h3>素材管理</h3>
        <div class="sub-tabs compact" id="mediaManagerTabs">
          <button type="button" class="sub-tab-btn active" data-media-tab="voice" onclick="switchMediaManagerTab('voice')">音源</button>
          <button type="button" class="sub-tab-btn" data-media-tab="bgm" onclick="switchMediaManagerTab('bgm')">BGM</button>
          <button type="button" class="sub-tab-btn" data-media-tab="intro" onclick="switchMediaManagerTab('intro')">片头</button>
          <button type="button" class="sub-tab-btn" data-media-tab="outro" onclick="switchMediaManagerTab('outro')">片尾</button>
        </div>
        <div style="margin-bottom:8px;display:flex;gap:8px;flex-wrap:wrap">
          <button class="clear-btn" id="btnAddMedia" onclick="showNewMediaForm()" style="background:var(--primary);color:#fff;border-color:var(--primary)"><svg class="ic" aria-hidden="true"><use href="#i-plus"></use></svg> <span id="btnAddMediaLabel">新建音源</span></button>
          <button class="clear-btn" onclick="exportMediaAssets()"><svg class="ic" aria-hidden="true"><use href="#i-upload"></use></svg> 导出</button>
          <button class="clear-btn" onclick="document.getElementById('importMediaFile').click()"><svg class="ic" aria-hidden="true"><use href="#i-download"></use></svg> 导入</button>
          <input type="file" id="importMediaFile" accept=".json" style="display:none" onchange="importMediaAssets(event)">
        </div>
        <div id="newMediaForm" style="display:none;background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:12px;margin-bottom:10px">
          <div style="display:flex;gap:8px;margin-bottom:8px"><input type="text" id="newMediaName" placeholder="素材名称" style="flex:1;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:13px"></div>
          <div style="display:flex;gap:8px;margin-bottom:8px"><input type="text" id="newMediaNote" placeholder="备注（可选）" style="flex:1;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px"></div>
          <div class="upload-zone" id="settingsUploadZone" onclick="document.getElementById('settingsMediaFile').click()" style="padding:14px">
            <div class="uz-icon" style="font-size:20px"><svg class="ic" aria-hidden="true"><use href="#i-mic"></use></svg></div>
            <div class="uz-text" id="settingsUploadText">点击上传音频文件</div>
          </div>
          <input type="file" id="settingsMediaFile" accept="audio/*" style="display:none" onchange="handleSettingsMediaUpload(event)">
          <div style="display:flex;gap:8px;margin-top:8px">
            <button class="clear-btn" onclick="submitNewMedia()" style="background:var(--green);color:#000;border-color:var(--green)"><svg class="ic" aria-hidden="true"><use href="#i-check"></use></svg> 保存</button>
            <button class="clear-btn" onclick="hideNewMediaForm()">取消</button>
          </div>
        </div>
        <div id="settingsMediaList"></div>
      </div>

      <div class="settings-group">
        <h3>说话人识别</h3>
        <div class="s-item">
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <label style="display:flex;align-items:center;gap:4px;font-size:12px;cursor:pointer"><input type="checkbox" id="cfgSpBracket" data-label="【姓名】格式" checked> 【姓名】</label>
            <label style="display:flex;align-items:center;gap:4px;font-size:12px;cursor:pointer"><input type="checkbox" id="cfgSpColon" data-label="姓名：格式" checked> 姓名：</label>
          </div>
        </div>
        <div style="margin-top:8px">
          <div id="speakerPatternsList"></div>
          <div class="save-source-row" style="margin-top:6px">
            <input type="text" id="newSpeakerPattern" placeholder="自定义正则，如 ^(\S+?)\s*>>>\s*">
            <button onclick="addSpeakerPattern()">添加</button>
          </div>
        </div>
        <div class="s-item" style="margin-top:6px"><label>防呆比例阈值</label><input type="number" id="cfgSpBalance" min="2" max="10" step="1" data-label="防呆比例阈值" style="width:80px"></div>
      </div>

      <div class="page-cfg-footer">
        <span>将本页配置：</span>
        <button onclick="exportGeneralSettings()">导出</button>
        <button onclick="document.getElementById('importGeneralFile').click()">导入</button>
        <button class="danger" onclick="resetGeneralSettings()">重置</button>
        <input type="file" id="importGeneralFile" accept=".json" style="display:none" onchange="importGeneralSettings(event)">
      </div>
    </div><!-- /settingsSubGeneral -->

    <!-- Pronunciation Rules + LLM Sub-Tab -->
    <div id="settingsSubRules" style="display:none">
      <div class="settings-group">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap">
          <h3 style="margin:0">读音替换规则</h3>
          <div style="display:flex;gap:4px">
            <button type="button" class="sub-tab-btn active" id="btnRulesVisual" onclick="switchRulesView('visual')" style="padding:4px 10px;font-size:11px">可视化编辑</button>
            <button type="button" class="sub-tab-btn" id="btnRulesJson" onclick="switchRulesView('json')" style="padding:4px 10px;font-size:11px">JSON 源码</button>
          </div>
        </div>

        <div id="rulesVisualWrap">
          <div id="rulesVisualList"></div>
          <button type="button" class="dl-btn" onclick="addPronunciationRule()" style="margin:6px 0 0;padding:5px 12px;font-size:12px"><svg class="ic" aria-hidden="true"><use href="#i-plus"></use></svg> 新增规则</button>
        </div>

        <div id="rulesJsonWrap" style="display:none">
          <textarea class="rules-json-editor" id="rulesJsonEditor" spellcheck="false"></textarea>
          <div id="rulesJsonError" style="font-size:11px;color:var(--red);margin-top:4px;display:none"></div>
          <div style="display:flex;gap:6px;margin-top:6px">
            <button type="button" class="dl-btn primary" onclick="applyRulesJsonSource()" style="margin:0;padding:4px 12px;font-size:11px">应用 JSON</button>
            <button type="button" class="dl-btn" onclick="syncRulesJsonEditor()" style="margin:0;padding:4px 10px;font-size:11px">格式化</button>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h3>大模型文本预处理</h3>
        <div class="s-item">
          <label>模型供应商</label>
          <select id="cfgLlmProvider" data-label="模型供应商" onchange="onLlmProviderPresetChange()">
            <option value="builtin-glm">内置 智谱 GLM（免费兜底）</option>
            <option value="zhipu">智谱 BigModel（自定义 Key）</option>
            <option value="openai">OpenAI 兼容</option>
            <option value="deepseek">DeepSeek</option>
            <option value="anthropic">Anthropic Claude</option>
            <option value="custom">自定义供应商</option>
          </select>
        </div>
        <div class="s-item">
          <label>API 调用方式</label>
          <select id="cfgLlmApiMethod" data-label="API 调用方式" onchange="onGlmConfigChanged()">
            <option value="openai-chat">OpenAI Chat Completions</option>
            <option value="anthropic">Anthropic Messages</option>
          </select>
        </div>
        <div class="s-item">
          <label>API 地址</label>
          <input type="text" id="cfgLlmApiUrl" data-label="API 地址" placeholder="https://open.bigmodel.cn/api/paas/v4/chat/completions" style="flex:1" onchange="onGlmConfigChanged()">
        </div>
        <div class="s-item">
          <label>模型名称</label>
          <input type="text" id="cfgLlmModel" data-label="模型名称" placeholder="glm-4-flash" style="flex:1" onchange="onGlmConfigChanged()">
        </div>
        <div class="s-item">
          <label>API Key</label>
          <input type="password" id="cfgGlmApiKey" placeholder="内置供应商留空即可" data-label="大模型 API Key" style="flex:1" oninput="onGlmConfigChanged()">
          <button onclick="testGlmApiKey()" style="margin-left:6px;padding:4px 10px;font-size:12px;border-radius:6px;border:1px solid var(--border);background:var(--surface2);color:var(--text);cursor:pointer">测试</button>
        </div>
        <div class="s-item">
          <label>预处理模式</label>
          <select id="cfgGlmPreprocess" data-label="大模型预处理模式" onchange="onGlmConfigChanged()">
            <option value="off">关闭（仅规则）</option>
            <option value="fallback">回退模式</option>
            <option value="always">始终使用大模型</option>
          </select>
        </div>
        <p id="glmKeyStatusHint" style="font-size:11px;color:var(--text2);margin-top:4px"></p>
        <div class="s-item" style="flex-direction:column;align-items:flex-start;gap:6px">
          <label>系统提示词（留空使用默认）</label>
          <textarea id="cfgGlmSystemPrompt" rows="5" data-label="大模型系统提示词" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:8px;border-radius:6px;font-size:12px;font-family:monospace;line-height:1.5;resize:vertical" onchange="onGlmConfigChanged()"></textarea>
          <div style="display:flex;gap:6px">
            <button onclick="resetGlmPrompt()" style="padding:4px 10px;font-size:11px;border-radius:6px;border:1px solid var(--border);background:var(--surface2);color:var(--text);cursor:pointer">恢复默认</button>
            <button onclick="previewGlmProcess()" style="padding:4px 10px;font-size:11px;border-radius:6px;border:1px solid var(--border);background:var(--surface2);color:var(--text);cursor:pointer">试跑预处理</button>
          </div>
        </div>
      </div>

      <div class="page-cfg-footer">
        <span>将本页配置：</span>
        <button onclick="exportRulesPageConfig()">导出</button>
        <button onclick="document.getElementById('importRulesPageFile').click()">导入</button>
        <button class="danger" onclick="resetRulesPageConfig()">重置</button>
        <input type="file" id="importRulesPageFile" accept=".json" style="display:none" onchange="importRulesPageConfig(event)">
      </div>
    </div><!-- /settingsSubRules -->

    <!-- Accounts Sub-Tab (v3.1.3) -->
    <div id="settingsSubAccounts" style="display:none">
      <div style="background:rgba(116,185,255,0.08);border:1px solid rgba(116,185,255,0.3);border-radius:8px;padding:11px 13px;margin-bottom:12px;font-size:12px;line-height:1.6;color:var(--text)">
        <div style="font-weight:600;color:var(--blue);margin-bottom:4px">使用说明（3 步轻松上手）</div>
        <div style="display:flex;flex-direction:column;gap:4px">
          <div>1. <strong>一次验证，长期生效</strong>：输入任意常用邮箱获取 6 位验证码（未注册邮箱自动注册并登录，免跳官网），登录态保存在当前浏览器本地长期有效，下次打开无需重登。</div>
          <div>2. <strong>多账号自由管理</strong>：可保存多个邮箱账号一键切换，并随时点击检查实时额度。</div>
          <div>3. <strong>支持 JSON 导入导出</strong>：一键导出账号配置 JSON，轻松同步到公司电脑、家用电脑或手机浏览器。</div>
        </div>
      </div>
      <div class="settings-group">
        <h3>当前生效身份</h3>
        <div id="nvActiveAccountCard" style="background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:12px;font-size:12px;line-height:1.6">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <div>
              <strong id="nvActiveName" style="font-size:13px">游客模式</strong>
              <span id="nvActiveBadge" style="margin-left:6px;padding:2px 7px;border-radius:10px;font-size:11px;background:var(--surface2);color:var(--text2)">/clone</span>
            </div>
            <div style="display:flex;gap:6px">
              <button class="clear-btn" onclick="checkActiveNvAccountDetail()" style="font-size:11px;padding:4px 9px">查验额度</button>
              <button class="clear-btn" onclick="switchNvAccount('guest')" style="font-size:11px;padding:4px 9px">切回游客</button>
            </div>
          </div>
          <div id="nvActiveMeta" style="margin-top:6px;color:var(--text2);font-size:11px">未登录时走游客通道（有每日次数上限），登录 NiceVoice 邮箱账号后自动走 /clone2 通道。</div>
        </div>
      </div>

      <div class="settings-group">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <h3 style="margin:0">云端音色槽位（非会员上限 3 个）</h3>
          <button class="clear-btn" onclick="loadNvRemoteVoices()" style="font-size:11px;padding:3px 8px">刷新云端音色</button>
        </div>
        <div id="nvRemoteVoiceList" style="background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:10px;font-size:11px;color:var(--text2)">
          登录邮箱账号后可点「刷新云端音色」查看并清理已占用的云端参考音色槽位；合成时若遇到 70001006 槽位已满也会自动回收最早的闲置槽位。
        </div>
      </div>

      <div class="settings-group">
        <h3>站内邮箱验证码登录（免进官网）</h3>
        <div style="background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:8px">
          <div style="display:flex;gap:6px">
            <input type="email" id="nvLoginEmail" placeholder="输入 NiceVoice 注册邮箱" style="flex:1;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:7px 10px;border-radius:6px;font-size:12px">
            <button class="clear-btn" id="btnNvSendOtp" onclick="nvSendEmailOtp()" style="white-space:nowrap;background:var(--primary);color:#fff;border-color:var(--primary)">发送验证码</button>
          </div>
          <div style="display:flex;gap:6px">
            <input type="text" id="nvLoginOtp" placeholder="输入邮件收到的验证码" style="flex:1;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:7px 10px;border-radius:6px;font-size:12px">
            <input type="text" id="nvLoginLabel" placeholder="备注名（可选）" style="width:110px;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:7px 10px;border-radius:6px;font-size:12px">
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <span id="nvLoginHint" style="font-size:11px;color:var(--text2)">新邮箱首次验证会自动完成注册并登录。</span>
            <button class="clear-btn" id="btnNvVerifyOtp" onclick="nvVerifyEmailOtp()" style="white-space:nowrap;background:var(--green,#16a34a);color:#fff;border-color:transparent">验证并登录</button>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <h3 style="margin:0">已保存账号列表（一键切换）</h3>
          <button class="clear-btn" onclick="toggleManualNvTokenForm()" style="font-size:11px;padding:3px 8px">+ 手动录入 Token</button>
        </div>
        <div id="nvManualTokenForm" style="display:none;background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:10px;margin-bottom:10px;flex-direction:column;gap:6px">
          <input type="text" id="nvManualEmail" placeholder="邮箱或备注名" style="background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px">
          <input type="text" id="nvManualAccountId" placeholder="Account ID (x-account)" style="background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px;font-family:monospace">
          <input type="password" id="nvManualToken" placeholder="Token (x-token)" style="background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px;font-family:monospace">
          <div style="display:flex;gap:6px;justify-content:flex-end">
            <button class="clear-btn" onclick="toggleManualNvTokenForm(false)" style="font-size:11px">取消</button>
            <button class="clear-btn" onclick="saveManualNvAccount()" style="font-size:11px;background:var(--primary);color:#fff;border-color:var(--primary)">保存并切换</button>
          </div>
        </div>
        <div id="nvAccountList" style="display:flex;flex-direction:column;gap:8px"></div>
      </div>

      <div class="page-cfg-footer">
        <span>账号列表（跨设备同步）：</span>
        <button onclick="exportNvAccounts()">导出</button>
        <button onclick="document.getElementById('importNvAccountsFile').click()">导入</button>
        <button class="danger" onclick="clearNvAccounts()">清空</button>
        <input type="file" id="importNvAccountsFile" accept=".json" style="display:none" onchange="importNvAccounts(event)">
      </div>
    </div><!-- /settingsSubAccounts -->
  </div><!-- /stabSettings -->

  <!-- History Tab -->
  <div id="stabHistory" style="display:none">
    <div class="s-item" style="margin-bottom:12px;padding-top:0">
      <label>最大保存条数</label>
      <input type="number" id="cfgMaxHistory" min="1" max="50" data-label="最大保存条数" style="width:80px">
    </div>
    <div class="history-list" id="historyList"></div>
  </div>

  <!-- About Tab -->
  <div id="stabAbout" style="display:none">
    <div id="readmeBody"></div>
  </div>
  </div><!-- /settings-body -->
</div>

<div class="modal-overlay" id="nvQuotaModal" onclick="if(event.target===this)closeNvQuotaModal()">
  <div class="modal-content" style="max-width:460px">
    <button class="modal-close" onclick="closeNvQuotaModal()" aria-label="关闭">&times;</button>
    <h2 id="nvQuotaModalTitle" style="color:var(--orange);margin-bottom:10px">配音已暂停</h2>
    <p id="nvQuotaModalMsg" style="margin-bottom:12px;color:var(--text)"></p>
    <div style="background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:10px 12px;font-size:12px;line-height:1.6;color:var(--text2);margin-bottom:16px">
      用常用邮箱收一次验证码即可自动注册/登录，<strong>一次设定长期生效</strong>，支持多账号管理与 JSON 导出导入。
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
      <button type="button" class="hdr-btn" onclick="closeNvQuotaModal()">稍后再说</button>
      <button type="button" class="hdr-btn" onclick="goToAccountFromQuotaModal()" style="background:var(--primary);border-color:var(--primary);color:#fff;font-weight:600">立即前往账号登录 / 切换</button>
    </div>
  </div>
</div>

<div class="toast" id="toast"></div>

<script>
// ==================== Constants & State ====================
var APP_VERSION = '3.1.4';
// v2.14: Client-side README_CONTENT (base64-decoded to avoid template literal escaping issues)
var README_CONTENT = (function() {
  var b64 = 'IyBUVFPor63pn7Plrp7pqozlrqQgdjMuMS4zCgo+IOWfuuS6jiBDbG91ZGZsYXJlIFdvcmtlciDnmoTmtY/op4jnq6/or63pn7PlhYvpmoYgVFRTIOW3peWFt++8iE5pY2VWb2ljZSDljZXlvJXmk44gKyDplb/mlofmnKzliIbmrrXlkIjmiJAgKyDlrZfluZXnlJ/miJAgKyDliarmmKDlt6XnqIvlr7zlh7rvvInjgIIKCiMjIOabtOaWsOaXpeW/lwoKIyMjIHYzLjEuMyAoMjAyNi0xMi0yOCkKLSAqKua4uOWuouaAgea4heaZsOW8leWvvCoq77ya5Y+z5LiK6KeS6LSm5Y+35oyJ6ZKu5Zyo5ri45a6i5qih5byP5LiL6auY5Lqu5pi+56S644CM5ri45a6i5qih5byPIMK3IOeCueatpOeZu+W9leOAje+8m+atpemqpOadoeS4i+aWueaWsOWinuWPr+WFs+mXreeahOa4uOWuouW8leWvvOadoe+8jOaYjuehruivtOaYjumCrueuseS4gOasoemqjOivgeWNs+WPr+iHquWKqOazqOWGjOeZu+W9leOAgeacrOacuua1j+iniOWZqOmVv+acn+eUn+aViOW5tuaUr+aMgeWkmui0puWPt+S4jiBKU09OIOi3qOiuvuWkh+WQjOatpeOAggotICoq6aKd5bqm6ICX5bC9L+eZu+W9lei/h+acn+eri+WNs+eGlOaWrSoq77ya6YGH5YiwIGA3MDAwMTAxMmDvvIjmuLjlrqLmr4/ml6XkuIrpmZDvvInjgIFgNzAwMDEwMDZg77yI6LSm5Y+36YWN6aKd55So5bC977yJ5oiWIGAyMDAwMTAwMGDvvIjnmbvlvZXmgIHov4fmnJ/vvInml7bnq4vljbPkuK3mraLlkI7nu63liIbmrrXlvqrnjq/vvIjkuI3lho3mr48gMTYg56eS56m66LeR5Ymp5L2Z5YiG5q6177yJ77yM5bm25by55Ye65Y+L5aW95byV5a+85by556qX55u06L6+6LSm5Y+355m75b2VL+WIh+aNouOAggotICoq5YiG5q616KGo5qC86ZSZ6K+v5Y+v6KeBKirvvJrlkIjmiJDlpLHotKXml7blnKjnirbmgIHliJflsZXnpLrnroDnn63ljp/lm6Dlj4rmgqzlgZzlrozmlbTplJnor6/kv6Hmga/vvIzkuI3lho3lj6rmmL7npLrjgIzlpLHotKXjgI3jgIIKLSAqKuS8mOWMluOAjOiuvue9riDihpIg6LSm5Y+344CN6K+05piO5Y2h54mHKirvvJrpobbpg6jmuIXmmbDnqoHlh7rjgIzkuIDmrKHpqozor4Hplb/mnJ/nlJ/mlYjjgI3jgIzlpJrotKblj7foh6rnlLHnrqHnkIbjgI3jgIzmlK/mjIEgSlNPTiDlr7zlhaXlr7zlh7rjgI3kuInlpKfnibnmgKfjgIIKCiMjIyB2My4xLjIgKDIwMjYtMTItMjgpCi0gKirkv67lpI0gTmljZVZvaWNlIGBjb2RlPTgwMDAzMDA1YO+8iOWPguiAg+WjsOmfs+S4jeWtmOWcqO+8iee8k+WtmOatu+W+queOryoq77ya5ZCI5oiQ5pe26YGH5YiwIGA4MDAwMzAwNWAg6Ieq5Yqo5riF55CG5aSx5pWI55qEIGByZWZJZGDvvIjlkKsgYHR0c19udl9mcF9jYWNoZWDjgIHkvJror53mn6XpqoznvJPlrZjkuI7pn7PmupDnu5HlrprvvInvvIzoh6rliqjlvLrliLbph43mlrDkuIrkvKDorq3nu4PkuIDmrKHpn7PoibLlubbnq4vljbPph43or5XlkIjmiJDvvIzkuI3lho3ph43lpI3mj5DkuqTlpLHmlYggSUQKLSAqKuS4peagvOaMiei0puWPt+S9nOeUqOWfn+malOemu+mfs+iJsue8k+WtmCoq77ya56e76ZmkIGB0dHNfbnZfZnBfY2FjaGVgIOWvueaXp+eJiOaXoOWJjee8gOa4uOWuoumUrueahOWbnumAgOivu+WPlu+8jOS4uumfs+a6kOS4juS8muivneafpemqjOe8k+WtmOWinuWKoOi0puWPt+S9nOeUqOWfn+e7keWumu+8iGBudlJlZmVyZW5jZVNjb3BlYO+8ie+8jOWIoOmZpOmfs+a6kOaXtuWQjOatpea4heeQhuW9k+WJjei0puWPt+eahOaMh+e6uee8k+WtmAoKIyMjIHYzLjEuMSAoMjAyNi0xMi0yOCkKLSDkv67lpI3nq5nlhoXpgq7nrrHpqozor4HnoIHnmbvlvZXmiJDlip/muLLmn5PotKblj7fliJfooajml7bop6blj5EgZXNjYXBlSHRtbCBpcyBub3QgZGVmaW5lZCDnmoTliY3nq6/miqXplJnvvIjnu5/kuIDmlLnnlKggZXNjSHRtbCDlubbooaXlhYUgZXNjYXBlSHRtbCDlhbzlrrnliKvlkI3vvIkKLSDooaXlhYUgY29kZT03MDAwMjAwNe+8iOmqjOivgeeggeWkseaViC/lt7LmtojogJfvvInjgIEyMDAwMTAwMO+8iOeZu+W9leaAgei/h+acn++8ieetieS4iua4uOmUmeivr+eggeeahOa4heaZsOS4reaWh+aPkOekugoKIyMjIHYzLjEuMCAoMjAyNi0xMi0yOCkKLSAqKuermeWGhemCrueusemqjOivgeeggeeZu+W9le+8iOWFjei/m+WumOe9ke+8iSoq77ya5Zyo44CM6K6+572uIOKGkiDotKblj7fjgI3kuK3lj6/nm7TmjqXovpPlhaXpgq7nrrHojrflj5blubbpqozor4EgTmljZVZvaWNlIOeZu+W9lemqjOivgeegge+8jOaXoOmcgOi3s+i9rOWumOe9keWNs+WPr+WujOaIkOeZu+W9leW5tuiHquWKqOS/neWtmOeZu+W9leaAgeOAggotICoq6YCa55So5aSa6LSm5Y+35YiH5o2i5bqV5bqnKirvvJrmlK/mjIHlnKjmnKzlnLDkv53lrZjlpJrkuKogTmljZVZvaWNlIOi0puWPt++8iOaUr+aMgemCrueusemqjOivgeeggeeZu+W9leaIluaJi+WKqOWhq+WFpSBUb2tlbu+8ie+8jOS4gOmUruWIh+aNouW9k+WJjeeUn+aViOi0puWPt+OAgeWunuaXtuafpemqjOeZu+W9leaAgeS4jumFjemineOAgeaUr+aMgSBKU09OIOWvvOWFpeWvvOWHuuS7peWcqOWkmue7iOerr++8iOWPsOW8j+acui/miYvmnLovV2luZG93cyAzNjXvvInpl7TlkIzmraXjgIIKLSAqKuacjeWKoeerr+m7mOiupOi0puWPt+aUr+aMgSoq77ya5pSv5oyB5ZyoIENsb3VkZmxhcmUgV29ya2VyIFNlY3JldCDphY3nva4gYE5WX0FDQ09VTlRgIOS4jiBgTlZfVE9LRU5gIOS9nOS4uuWboumYn+m7mOiupOWFseS6q+i0puWPt++8jOWHreaNruS4jeiQveWJjeerr+OAggotICoq6Ieq5YqoIGAvY2xvbmVgIOS4jiBgL2Nsb25lMmAg6Lev55SxICsg6Z+z6Imy57yT5a2Y6ZqU56a7KirvvJrlt7LnmbvlvZXmgIHoh6rliqjotbAgYC9jbG9uZTIvKmAg562+5ZCN6L2s5Y+R5bm25oyJ6LSm5Y+36ZqU56a7IFNIQS0yNTYg6Z+z5rqQ5oyH57q557yT5a2Y77yM5YiH5Y+35LiN5Liy6Z+z6Imy77yb5ri45a6i5oCB5L+d5oyBIGAvY2xvbmUvKmAg5YW85a6544CCCi0gKirpmZDpop0v55m75b2V6L+H5pyf5b+r6YCf5aSx6LSl5o+Q56S6KirvvJrpgYfliLAgYDcwMDAxMDEyYO+8iOa4uOWuouavj+aXpeS4iumZkO+8ieOAgWA3MDAwMTAwNmDvvIjotKblj7fphY3pop3nlKjlsL3vvInmiJYgYDIwMDAxMDAwYO+8iOeZu+W9lei/h+acn++8ieeri+WNs+S4reatouW5tue7meWHuuaYjuehruS4reaWh+aPkOekuu+8jOmBv+WFjeaXoOaEj+S5iemHjeivleinpuWPkemZkOa1ge+8m+aUr+aMgeWwhuWIhuauteWtl+aVsOS4iumZkOiwg+iHsyAxLDAwMCDlrZfvvIjpgILphY3ku5jotLnlpZfppJDvvInjgIIKCiMjIyB2My4wLjIgKDIwMjYtMTItMjUpCi0gKirkv67lpI0gTmljZVZvaWNlIOWQiOaIkOaKpemUmSA3MDAwMTAwNyoq77ya5LiK5ri4IGAvY2xvbmUvdHRzYCDljYfnuqfkuLrlvLrliLbmoKHpqowgSE1BQy1TSEEyNTYg562+5ZCN5bm25bCGIGB4LWNvZGVgIOeUsSBgMTEwYCDljYfoh7MgYDExN2DvvIjpmYTluKYgYHgtdGltZXpvbmUtb2Zmc2V0YO+8ieOAgue7n+S4gOmAmui/hyBgbnZQcm94eWAg562+5ZCN6L2s5Y+RIGAvY2xvbmUvdHRzYCDkuI4gYC9jbG9uZS9nZXRJdGVtQnlUYXNrU25g77yM5bm25aKe5YqgIGBhdWRpb1VybDJgIOS4i+i9veWFnOW6leOAggoKIyMjIHYzLjAuMSAoMjAyNi0xMi0xMSkKLSAqKuWTgeeJjOS4jueJiOacrOe7n+S4gCoq44CBU3RlcCAxIOWkmuagvOW8j+aWh+aho+WvvOWFpe+8iGAuZG9jeGAvYC5tZGAvYC50eHRg77yJ44CB5YWo57Sg5p2Q5aSH5rOo57yW6L6R44CB5L+u5aSNIFN0ZXAgMiDluKYgQkdNIOivleWQrOS4juaIkOeJh+a3t+mfs+OAggoKIyMjIHYyLjI5LjAgfiB2Mi4yNS4wICgyMDI2LTEyLTA5IH4gMTItMTApCi0g6K6+572u6Z2i5p2/5ouG5YiG44CB6K+76Z+z6KeE5YiZIEpTT04g5YyW5LiO5aSn5qih5Z6L6aKE5aSE55CG44CB5Zub57G757Sg5p2Q57uf5LiA566h55CG44CB5qiq5o6S5LiJ5q2l5ZCR5a+844CBU3RlcCAyIOWPjOagj+agh+e6oiBkaWZm44CBU0hBLTI1NiDpn7PmupDmjIfnurnnvJPlrZjjgII=';
  var binary = atob(b64);
  var bytes = new Uint8Array(binary.length);
  for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
})();
// v2.14: Default GLM system prompt (editable in settings)
var DEFAULT_GLM_PROMPT = '你是一个中文TTS语音合成文本预处理助手。将输入文本转换为最适合朗读、顺滑不卡顿的中文口播文本。规则：\\n'
  + '1. 数字按数位转中文读法：403→四百零三，1000→一千，7000→七千，4999→四千九百九十九，126.5→一百二十六点五\\n'
  + '2. 年份、年代和届级逐字读：2026年→二零二六年，2024-2026年→二零二四到二零二六年，95后→九五后，00后→零零后，2026届→二零二六届\\n'
  + '3. 营销词连读：618大促→六一八大促，双11→双十一，双12→双十二\\n'
  + '4. 百分号与负数/区间：80.3%→百分之八十点三，10%-20%→百分之十到百分之二十，-15%→负百分之十五\\n'
  + '5. 标点规范（消除卡顿与误读）：\\n'
  + '   - 引号“”‘’与书名号《》→ 直接去除，不要替换成逗号\\n'
  + '   - 顿号、/破折号——/省略号……/全角冒号：→ 统一转为逗号，切勿把省略号写成“等等”\\n'
  + '6. 符号转文字：≥→大于等于，℃→度，×→乘以，100元/月→一百元每月，A/B→A或B，¥100→一百元\\n'
  + '7. 保持原文意思与语序不变，不要增删实质内容，不要输出解释或前缀，直接输出转换结果。';

var S = {
  engine: 'nicevoice',  // v2.21: NiceVoice is the only engine (IDX/KK removed)
  audioSources: [],       // saved voices: [{id, name, audioBase64, nvReferenceId, kkVoiceId, addedAt, lastSyncAt}]
  activeSourceId: '',
  segments: [],
  segmentBuffers: [],
  segmentDurations: [],
  resultWavBlob: null,
  resultSrt: '',
  resultWavUrl: null,     // Object URL for playback, reuse for download
  isGenerating: false,
  cancelRequested: false,
  elapsedTimer: null,
  elapsedStart: 0,
  downloadTimestamp: '',
  docxFileName: '',       // e.g. "0525 韩星见面会" (without .docx extension)
  projectName: '',        // for file naming: docxFileName or timestamp
  // NiceVoice state
  nvCloneBusy: false,
  nvLastTtsAt: 0,
  nvVerifiedRefs: {},     // { [referenceId]: verifiedTimestamp }
  currentStep: 1,         // 1 | 2 | 3
  previewSegments: [],    // Step 2 prepared segments [{text, textPlain, speaker, lines, afterText}]
  previewAudioCache: {},  // { [segIdx]: { audioBlob, audioUrl, duration, preparedText, voiceKey } }
  previewAuditionBusy: {},// { [segIdx]: true }
  previewScriptHash: '',  // detect text changes when returning to Step 1
  serverGlmAvailable: false,
  // Speaker state
  speakerMode: 'single',  // 'single' | 'multi'
  detectedSpeakers: [],    // [{name, lineCount, charCount}]
  speakerAssignments: {},  // { '小娱': sourceId, '乐乐': sourceId }
  speakerVoiceData: {},    // { '小娱': { audioFile, nvReferenceId, kkVoiceId }, ... } - populated during generation
  // New voice form state
  newVoiceAudioData: null, // { dataUrl, base64, wavBlob } - temp data for new voice form
  // Config
  config: {
    engine: 'nicevoice',
    // NiceVoice (v2.26: empirically verified 200-char hard limit; default 180 chars/seg sentence-preserving)
    nvWait: 16,
    nvMaxChars: 180,
    nvMaxPoll: 60,
    segGapMs: 150,
    trimSilenceEnabled: true,
    audioHealthCheck: true,
    glmApiKey: '',
    glmPreprocess: 'fallback',
    configSchemaVersion: 226,
    // History
    maxHistory: 10,
    // Speaker patterns
    spBracket: true,     // enable 【name】 pattern
    spColon: true,       // enable name: pattern
    spCustomPatterns: [], // custom regex patterns (strings)
    spBalanceThreshold: 5, // anti-fool ratio threshold
    // v2.14: GLM system prompt (editable in settings)
    glmSystemPrompt: '',  // empty = use DEFAULT_GLM_PROMPT
    // v2.29: Generalized LLM config (built-in GLM uses same schema)
    llmConfig: {
      provider: 'builtin-glm',
      apiMethod: 'openai-chat',
      apiUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
      model: 'glm-4-flash',
      apiKey: '',
      mode: 'fallback',
      systemPrompt: ''
    },
    // v2.29: Unified JSON pronunciation rules
    pronunciationRules: null,
    // v2.29: Media selections (assets stored in MEDIA_KINDS browser storage)
    bgmEnabled: false,
    selectedBgmId: '',
    bgmAudioBase64: '',
    bgmVolume: 0.126,
    bgmDuckDepth: 0.5,
    bgmDuckFadeMs: 300,
    voiceVolume: 1.0,
    // Voice normalization
    voiceNormalizeEnabled: true,
    voiceTargetPeakDb: -3,
    speakerRmsEqualize: true,
    femaleCompress: true,
    // Intro / Outro independent controls
    introEnabled: false,
    outroEnabled: false,
    selectedIntroId: '',
    selectedOutroId: '',
    introAudioBase64: '',
    outroAudioBase64: '',
    introFadeEnabled: true,
    introFadeMs: 500,
    outroFadeEnabled: true,
    outroFadeMs: 500
  }
};

// ==================== JSZip Async Loader ====================
var _jszipPromise = null;
function loadJSZip() {
  if (!_jszipPromise) {
    _jszipPromise = new Promise(function(resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
      s.onload = resolve;
      s.onerror = function() { reject(new Error('Failed to load JSZip')); };
      document.head.appendChild(s);
    });
  }
  return _jszipPromise;
}

var E = {};
function cacheElements() {
  ['apiDot','apiText','generateBtn','genBtnText',
   'nvSettings','idxSettings','cfgEngine','settingsSourceList',
   'textInput','charCount','lineCount','segCount','docxInfo','docxDropOverlay',
   'textCard','cancelBtn','progressBar','progressFill','elapsed',
   'segTable','segBody','resultSection','resultAudio','settingsPanel','settingsOverlay',
   'historyList','readmeBody','toast','stabSettings','stabHistory','stabAbout',
   'cfgNvWait','cfgNvMaxChars','cfgNvMaxPoll','cfgApiBase','cfgLanguage','btnKK','kkCfgCard','kkConn','kkSettings','logBox','cfPanel','cfIP','cfUUID','cfUrl','cfIframe','cfIframeOverlay','cfRaw',
   'cfgMaxChars','cfgConcurrency','cfgRetry','cfgPollInterval','cfgMaxHistory',
   'speakerCard','speakerList','speakerWarning','speakerWarningText','speakerModeLabel',
   'cfgSpBracket','cfgSpColon','speakerPatternsList','cfgSpBalance',
   'previewCard','previewBody','previewBtn','regenGlmBtn','applyPreviewBtn',
   'cfgGlmSystemPrompt','cfgBgmEnabled','cfgBgmVolume','cfgBgmVolumeVal','cfgBgmDuckDepth','cfgBgmDuckDepthVal',
   'cfgVoiceNormalize','cfgVoiceTargetPeak','cfgSpeakerRms','cfgFemaleCompress',
   'cfgIntroOutroEnabled','cfgIntroOutroFade','cfgIntroOutroMode',
   'alternationWarning','alternationFixBtn','metadataCard','metadataTitle','metadataShownotes','metadataTags','genMetadataBtn'
  ].forEach(function(id) { E[id] = document.getElementById(id); });
}

// ==================== Init ====================
window.addEventListener('DOMContentLoaded', function() {
  cacheElements();
  loadConfig();
  loadAudioSources();
  checkApiStatus();
  initDocxDragDrop();
  initUploadZoneDragDrop(); // v2.20
  updateTextStats();
  applyConfigToUI();
  switchEngine(S.config.engine || 'nicevoice');
  // v2.14: Auto-save + toast on any settings change (debounced)
  var _saveTimer = null;
  function describeSettingChange(el) {
    if (!el || el.type === 'file') return '';
    var lbl = el.getAttribute('data-label') || '';
    if (!lbl && el.closest && el.closest('.s-item')) {
      var lbEl = el.closest('.s-item').querySelector('label');
      if (lbEl) lbl = lbEl.textContent.trim();
    }
    if (!lbl) return '设置已保存';
    if (el.type === 'checkbox') return '已保存：' + (el.checked ? '启用 ' : '关闭 ') + lbl;
    if (el.type === 'password') return '已保存：' + lbl;
    var val = el.tagName === 'SELECT' ? (el.options[el.selectedIndex] ? el.options[el.selectedIndex].text : el.value) : el.value;
    if (String(val).length > 24) val = String(val).substring(0, 24) + '...';
    return '已保存：' + lbl + ' = ' + val;
  }
  document.getElementById('settingsPanel').addEventListener('change', function(e) {
    var tag = e.target.tagName;
    if ((tag === 'INPUT' && e.target.type !== 'file') || tag === 'SELECT' || tag === 'TEXTAREA') {
      saveConfig();
      var desc = describeSettingChange(e.target);
      if (desc) { showToast(desc, 'success'); appLog('[设置] ' + desc, 'i'); }
    }
  });
  document.getElementById('settingsPanel').addEventListener('input', function(e) {
    var tag = e.target.tagName;
    if ((tag === 'INPUT' && (e.target.type === 'number' || e.target.type === 'password')) || tag === 'TEXTAREA') {
      clearTimeout(_saveTimer);
      var targetEl = e.target;
      _saveTimer = setTimeout(function() {
        saveConfig();
        var desc = describeSettingChange(targetEl);
        if (desc) showToast(desc, 'success');
      }, 800);
    }
  });
});

// ==================== Engine Switching ====================
function switchEngine(eng) {
  // v2.21: NiceVoice is the only engine; kept for compatibility with old calls
  S.engine = 'nicevoice';
  S.config.engine = 'nicevoice';
  var btnNV = E.btnNV;
  var genBtn = E.generateBtn;
  var genBtnText = E.genBtnText;
  var nvSettings = E.nvSettings;
  if (btnNV) btnNV.className = 'engine-btn active-nv';
  if (genBtn) genBtn.className = 'gen-btn nv-active';
  if (genBtnText) genBtnText.innerHTML = svgIcon('zap') + ' 开始合成 (NiceVoice)';
  if (nvSettings) nvSettings.style.display = '';
  updateTextStats();
  updateWizardGuards();
  checkApiStatus();
}


// ==================== v3.1.0 NiceVoice Account Login & Switcher Base ====================
var NV_ACCOUNTS_KEY = 'tts_nv_accounts_v1';
var _nvOtpTimer = null;

function loadNvAccountStore() {
  try {
    var raw = localStorage.getItem(NV_ACCOUNTS_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.accounts)) {
        return { activeId: parsed.activeId || 'guest', accounts: parsed.accounts };
      }
    }
  } catch(e) {}
  return { activeId: 'guest', accounts: [] };
}

function saveNvAccountStore(store) {
  try { localStorage.setItem(NV_ACCOUNTS_KEY, JSON.stringify(store)); } catch(e) {}
}

function getActiveNvAccount() {
  var store = loadNvAccountStore();
  if (store.activeId === 'server' && S.serverNvAuthAvailable) {
    return { mode: 'server', id: 'server', label: '服务器账号', email: '' };
  }
  if (store.activeId && store.activeId !== 'guest' && store.activeId !== 'server') {
    for (var i = 0; i < store.accounts.length; i++) {
      if (store.accounts[i].id === store.activeId) {
        return {
          mode: 'custom',
          id: store.accounts[i].id,
          token: store.accounts[i].token,
          email: store.accounts[i].email || '',
          label: store.accounts[i].label || store.accounts[i].email || store.accounts[i].id,
          detailText: store.accounts[i].detailText || ''
        };
      }
    }
  }
  if (store.activeId !== 'guest' && S.serverNvAuthAvailable) {
    return { mode: 'server', id: 'server', label: '服务器账号', email: '' };
  }
  return { mode: 'guest', id: 'guest', label: '游客模式', email: '' };
}

function getNvAccountScope() {
  var act = getActiveNvAccount();
  return act.mode === 'custom' ? ('acct_' + act.id) : act.mode;
}

function getNvAuthHeaders(overrideAcct) {
  var hdrs = { 'Content-Type': 'application/json' };
  var act = overrideAcct || getActiveNvAccount();
  if (act.mode === 'custom' && act.id && act.token) {
    hdrs['x-nv-auth-mode'] = 'custom';
    hdrs['x-nv-account'] = act.id;
    hdrs['x-nv-token'] = act.token;
  } else if (act.mode === 'server') {
    hdrs['x-nv-auth-mode'] = 'server';
  } else {
    hdrs['x-nv-auth-mode'] = 'guest';
  }
  return hdrs;
}

// v3.1.5: Browser-direct /clone2/* (via Worker /api/nv/sign) for logged-in accounts to bypass CF Worker IP 70002002; auto-fallback to Worker proxy
async function nvPostDirectOrProxy(subPath, bodyObj, overrideAcct) {
  var act = overrideAcct || getActiveNvAccount();
  if (act && act.mode === 'custom' && act.id && act.token) {
    try {
      var sResp = await fetch('/api/nv/sign', {
        method: 'POST',
        headers: getNvAuthHeaders(overrideAcct),
        body: JSON.stringify({ subPath: subPath, body: bodyObj })
      });
      var sData = await sResp.json();
      if (sData && sData.ok && sData.url && sData.headers) {
        var dResp = await fetch(sData.url, {
          method: 'POST',
          headers: sData.headers,
          body: sData.bodyText
        });
        var dText = await dResp.text();
        try {
          var parsed = JSON.parse(dText);
          if (subPath === '/tts') appLog('[NV] 浏览器直连 /clone2/tts (走本机出口) => code=' + parsed.code, 'i');
          return parsed;
        } catch(pe) {
          return { code: dResp.status, raw: dText };
        }
      }
    } catch(directErr) {
      appLog('[NV] 浏览器直连 ' + subPath + ' 失败(' + (directErr && directErr.message || directErr) + ')，自动回退 Worker 代理', 'w');
    }
  }
  var pResp = await fetch('/api/nv' + subPath, {
    method: 'POST',
    headers: getNvAuthHeaders(overrideAcct),
    body: JSON.stringify(bodyObj)
  });
  return await pResp.json();
}

async function nvFetch(apiPath, bodyObj, overrideAcct) {
  return await fetch(apiPath, {
    method: 'POST',
    headers: getNvAuthHeaders(overrideAcct),
    body: JSON.stringify(bodyObj || {})
  });
}

function openAccountSettings() {
  var panel = E.settingsPanel;
  if (!panel.classList.contains('open') || _currentSidePanelTab !== 'settings') {
    openSidePanel('settings');
  }
  switchSettingsSubTab('accounts');
}

var _guestBannerDismissed = false;

function dismissGuestLoginBanner() {
  _guestBannerDismissed = true;
  var banner = document.getElementById('guestLoginBanner');
  if (banner) banner.style.display = 'none';
}

function renderNvAccountBadge() {
  var el = document.getElementById('navAccountLabel');
  var btn = document.getElementById('btnNavAccount');
  var banner = document.getElementById('guestLoginBanner');
  var act = getActiveNvAccount();
  if (el) {
    if (act.mode === 'custom') {
      var shortName = act.label || act.email || act.id;
      if (shortName.length > 14) shortName = shortName.substring(0, 12) + '…';
      el.textContent = shortName;
    } else if (act.mode === 'server') {
      el.textContent = '服务器账号';
    } else {
      el.textContent = '游客模式 · 点此登录';
    }
  }
  if (btn) {
    if (act.mode === 'guest') btn.classList.add('guest-highlight');
    else btn.classList.remove('guest-highlight');
  }
  if (banner) {
    banner.style.display = (act.mode === 'guest' && !_guestBannerDismissed) ? 'flex' : 'none';
  }
}

function showNvQuotaModal(code, message) {
  var modal = document.getElementById('nvQuotaModal');
  var titleEl = document.getElementById('nvQuotaModalTitle');
  var msgEl = document.getElementById('nvQuotaModalMsg');
  if (!modal || !titleEl || !msgEl) return;
  if (code === 70001012) {
    titleEl.textContent = '游客每日免费次数已用完';
  } else if (code === 70001006) {
    titleEl.textContent = '当前账号额度或音色槽位已达上限';
  } else if (code === 20001000) {
    titleEl.textContent = '账号登录态已过期';
  } else if (code === 70002002) {
    titleEl.textContent = '上游合成连续失败（70002002）';
  } else {
    titleEl.textContent = '配音已暂停';
  }
  msgEl.textContent = message || '当前身份暂无法继续配音，请登录或切换账号后重试。';
  modal.classList.add('open');
}

// v3.1.4: Remote voice slot management (/clone2/getRefAudioList & /clone2/deleteRefAudio)
async function nvFetchRemoteVoiceList() {
  var act = getActiveNvAccount();
  if (!act || act.mode === 'guest') return null;
  var resp = await fetch('/api/nv/getRefAudioList', {
    method: 'POST',
    headers: getNvAuthHeaders(),
    body: JSON.stringify({})
  });
  var data = await resp.json();
  if (data && data.code === 200 && data.data && Array.isArray(data.data.refList)) {
    return data.data.refList;
  }
  return null;
}

async function nvDeleteRemoteVoiceById(refId) {
  if (!refId) return false;
  var resp = await fetch('/api/nv/deleteRefAudio', {
    method: 'POST',
    headers: getNvAuthHeaders(),
    body: JSON.stringify({ referenceId: refId })
  });
  var data = await resp.json();
  if (data && data.code === 200) {
    if (typeof invalidateNvRefId === 'function') invalidateNvRefId(refId, null);
    return true;
  }
  return false;
}

async function nvReclaimOldestRemoteVoice(excludeRefIds) {
  try {
    var list = await nvFetchRemoteVoiceList();
    if (!list || !list.length) return false;
    var excludeSet = {};
    (excludeRefIds || []).forEach(function(id) { if (id) excludeSet[id] = true; });
    var candidates = list.filter(function(item) { return item && item.referenceId && !excludeSet[item.referenceId]; });
    if (!candidates.length) candidates = list.filter(function(item) { return item && item.referenceId; });
    if (!candidates.length) return false;
    // Prefer oldest entry (sort by createTime/createdAt/updatedAt ascending if present, else take last item)
    candidates.sort(function(a, b) {
      var ta = Number(a.createTime || a.createdAt || a.updateTime || 0);
      var tb = Number(b.createTime || b.createdAt || b.updateTime || 0);
      if (ta && tb) return ta - tb;
      return 0;
    });
    var victim = (candidates[0].createTime || candidates[0].createdAt) ? candidates[0] : candidates[candidates.length - 1];
    appLog('[NV] 尝试自动清理云端旧音色槽位: ' + (victim.referenceName || victim.name || '') + ' (' + victim.referenceId + ')', 'w');
    var ok = await nvDeleteRemoteVoiceById(victim.referenceId);
    if (ok) {
      appLog('[NV] 已释放云端音色槽位 refId=' + victim.referenceId, 's');
      return true;
    }
    return false;
  } catch(e) {
    appLog('[NV] 自动清理云端音色槽位异常: ' + e.message, 'w');
    return false;
  }
}

async function loadNvRemoteVoices() {
  var box = document.getElementById('nvRemoteVoiceList');
  if (!box) return;
  var act = getActiveNvAccount();
  if (!act || act.mode === 'guest') {
    box.innerHTML = '<div style="color:var(--text2)">当前为游客模式，请先登录邮箱账号后再管理云端音色槽位。</div>';
    return;
  }
  box.innerHTML = '<div style="color:var(--text2)">正在查询云端音色列表...</div>';
  try {
    var list = await nvFetchRemoteVoiceList();
    if (!list) {
      box.innerHTML = '<div style="color:var(--red,#ef4444)">查询失败，请先点击「查验额度」确认登录态有效。</div>';
      return;
    }
    if (!list.length) {
      box.innerHTML = '<div style="color:var(--green,#16a34a)">当前账号云端暂无已占用音色槽位（0 个）。</div>';
      return;
    }
    var html = '<div style="margin-bottom:6px;color:var(--text)">当前账号云端已存 <strong>' + list.length + '</strong> 个音色：</div>';
    html += '<div style="display:flex;flex-direction:column;gap:6px">';
    list.forEach(function(item) {
      var rid = String(item.referenceId || '');
      var rname = String(item.referenceName || item.name || '未命名音色');
      html += '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;background:var(--surface2);border-radius:6px">';
      html += '<div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><strong style="color:var(--text)">' + escHtml(rname) + '</strong> <span style="font-family:monospace;color:var(--text2)">(' + escHtml(rid) + ')</span></div>';
      html += '<button class="clear-btn" data-ref="' + escHtml(rid) + '" onclick="deleteNvRemoteVoiceUI(this.dataset.ref)" style="font-size:11px;padding:2px 8px;color:var(--red,#ef4444);border-color:rgba(239,68,68,0.4);white-space:nowrap">删除</button>';
      html += '</div>';
    });
    html += '</div>';
    box.innerHTML = html;
  } catch(e) {
    box.innerHTML = '<div style="color:var(--red,#ef4444)">查询异常：' + escHtml(e.message) + '</div>';
  }
}

async function deleteNvRemoteVoiceUI(refId) {
  if (!refId) return;
  try {
    var ok = await nvDeleteRemoteVoiceById(refId);
    if (ok) {
      showToast('已删除云端音色 ' + refId, 'success');
      appLog('[账号] 手动删除云端音色 refId=' + refId, 's');
      loadNvRemoteVoices();
    } else {
      showToast('删除云端音色失败，请刷新重试', 'error');
    }
  } catch(e) {
    showToast('删除异常: ' + e.message, 'error');
  }
}

function closeNvQuotaModal() {
  var modal = document.getElementById('nvQuotaModal');
  if (modal) modal.classList.remove('open');
}

function goToAccountFromQuotaModal() {
  closeNvQuotaModal();
  openAccountSettings();
}

function switchNvAccount(targetId) {
  var store = loadNvAccountStore();
  store.activeId = targetId || 'guest';
  saveNvAccountStore(store);
  // Reset in-memory session voice cache so new account uses its own /clone2 referenceIds
  if (S.nvVoiceCache) S.nvVoiceCache = {};
  if (S.nvVerifiedRefs) S.nvVerifiedRefs = {};
  if (typeof syncSpeakerVoiceCache === 'function') syncSpeakerVoiceCache();
  if (typeof renderSettingsVoiceList === 'function') renderSettingsVoiceList();
  renderNvAccountBadge();
  renderNvAccountsUI();
  var act = getActiveNvAccount();
  appLog('[账号] 已切换生效身份：' + act.label + ' (' + (act.mode === 'guest' ? '/clone' : '/clone2') + ')', 's');
  showToast('已切换账号：' + act.label, 'success');
}

function formatNvDetailSummary(d) {
  if (!d || typeof d !== 'object') return '已验证有效';
  var parts = [];
  if (d.membership && d.membership.name) parts.push('套餐: ' + d.membership.name);
  else if (d.planName) parts.push('套餐: ' + d.planName);
  else if (d.vipLevel !== undefined) parts.push(d.vipLevel > 0 ? ('会员 Lv.' + d.vipLevel) : '免费版');
  if (d.remainCount !== undefined) parts.push('剩余次数: ' + d.remainCount);
  else if (d.dailyRemain !== undefined) parts.push('今日剩余: ' + d.dailyRemain);
  else if (d.ttsRemain !== undefined) parts.push('今日剩余: ' + d.ttsRemain);
  else if (d.points !== undefined) parts.push('点数: ' + d.points);
  if (d.maxChars !== undefined) parts.push('单次上限: ' + d.maxChars + '字');
  if (!parts.length) {
    var keys = Object.keys(d).slice(0, 4);
    parts.push('登录态有效 (' + keys.join(', ') + ')');
  }
  return parts.join(' | ');
}

async function checkNvAccountDetailById(acctId) {
  var store = loadNvAccountStore();
  var overrideAcct = null;
  if (acctId === 'server') {
    overrideAcct = { mode: 'server', id: 'server', label: '服务器账号' };
  } else {
    for (var i = 0; i < store.accounts.length; i++) {
      if (store.accounts[i].id === acctId) {
        overrideAcct = { mode: 'custom', id: store.accounts[i].id, token: store.accounts[i].token, label: store.accounts[i].label || store.accounts[i].email };
        break;
      }
    }
  }
  if (!overrideAcct) {
    showToast('当前为游客模式，无需查验账号', 'info');
    return;
  }
  try {
    var resp = await nvFetch('/api/nv/auth/detail', {}, overrideAcct);
    var data = await resp.json();
    appLog('[账号] /user/detail (' + overrideAcct.label + ') => ' + JSON.stringify(data).substring(0, 350), 'i');
    if (data && data.code === 200) {
      var summary = formatNvDetailSummary(data.data);
      if (overrideAcct.mode === 'custom') {
        for (var j = 0; j < store.accounts.length; j++) {
          if (store.accounts[j].id === acctId) {
            store.accounts[j].detailText = summary;
            store.accounts[j].checkedAt = Date.now();
            break;
          }
        }
        saveNvAccountStore(store);
      }
      renderNvAccountsUI();
      showToast('验活成功：' + summary, 'success');
    } else if (data && data.code === 20001000) {
      showToast('登录态已过期，请重新验证登录', 'error');
    } else {
      var errMsg = (data && data.msg && (data.msg.toastZh || data.msg.toast)) || ('返回 code=' + (data && data.code));
      showToast('查验失败：' + errMsg, 'error');
    }
  } catch(e) {
    showToast('查验异常：' + e.message, 'error');
  }
}

async function checkActiveNvAccountDetail() {
  var act = getActiveNvAccount();
  if (act.mode === 'guest') {
    showToast('当前为游客模式（有每日次数限制），请先登录邮箱账号', 'info');
    return;
  }
  await checkNvAccountDetailById(act.id);
}

function formatNvAuthError(data, fallbackPrefix) {
  var code = data && data.code;
  var zhMap = {
    70002005: '验证码已失效、已被使用或输入有误，请重新点击发送验证码',
    70002001: '邮箱格式不正确，请检查后重试',
    70002002: '验证码发送过于频繁，请稍后再试',
    70002003: '验证码已过期，请重新发送验证码',
    70002004: '验证码错误次数过多，请稍后再试',
    20001000: '登录态已过期，请重新验证登录',
    70001007: '请求签名校验异常，请刷新页面后重试',
    70001012: '当前账号今日额度已用完，请切换账号或明日重试',
    70001006: '当前账号今日额度已用完，请切换账号或明日重试',
    80003005: '参考声音不存在或已失效，已清理失效缓存，请重试或重新上传参考音频'
  };
  if (code && zhMap[code]) return zhMap[code] + '（code=' + code + '）';
  var raw = data && data.msg && (data.msg.toastZh || data.msg.toast);
  if (raw) return String(raw) + (code ? ('（code=' + code + '）') : '');
  return (fallbackPrefix || '操作失败') + (code !== undefined ? ('（code=' + code + '）') : '');
}

async function nvSendEmailOtp() {
  var emailEl = document.getElementById('nvLoginEmail');
  var btn = document.getElementById('btnNvSendOtp');
  var hint = document.getElementById('nvLoginHint');
  var email = emailEl ? emailEl.value.trim() : '';
  if (!email || email.indexOf('@') < 1) {
    showToast('请输入有效的邮箱地址', 'error');
    return;
  }
  if (btn) btn.disabled = true;
  if (hint) hint.textContent = '正在发送验证码...';
  try {
    var resp = await fetch('/api/nv/auth/send-otp', {
      method: 'POST',
      headers: getNvAuthHeaders(),
      body: JSON.stringify({ email: email })
    });
    var data = await resp.json();
    appLog('[账号] sendEmailOtp(' + email + ') => ' + JSON.stringify(data).substring(0, 300), 'i');
    if (data && data.code === 200) {
      if (hint) hint.textContent = '验证码已发送至 ' + email + '，请查收邮件（含垃圾箱）并输入。';
      showToast('验证码已发送，请查收邮件', 'success');
      var sec = (data.retryAfter && Number(data.retryAfter) > 0) ? Number(data.retryAfter) : 60;
      if (_nvOtpTimer) clearInterval(_nvOtpTimer);
      _nvOtpTimer = setInterval(function() {
        sec--;
        if (btn) btn.textContent = sec > 0 ? (sec + 's') : '发送验证码';
        if (sec <= 0) {
          clearInterval(_nvOtpTimer);
          _nvOtpTimer = null;
          if (btn) btn.disabled = false;
        }
      }, 1000);
      return;
    }
    var msg = formatNvAuthError(data, '发送失败');
    if (hint) hint.textContent = '发送失败：' + msg;
    showToast(msg, 'error');
    if (btn) btn.disabled = false;
  } catch(e) {
    if (hint) hint.textContent = '发送异常：' + e.message;
    showToast('发送异常：' + e.message, 'error');
    if (btn) btn.disabled = false;
  }
}

async function nvVerifyEmailOtp() {
  var email = (document.getElementById('nvLoginEmail') || {}).value || '';
  var otp = (document.getElementById('nvLoginOtp') || {}).value || '';
  var label = (document.getElementById('nvLoginLabel') || {}).value || '';
  var btn = document.getElementById('btnNvVerifyOtp');
  var hint = document.getElementById('nvLoginHint');
  email = email.trim(); otp = otp.trim(); label = label.trim();
  if (!email || !otp) {
    showToast('请先填写邮箱和验证码', 'error');
    return;
  }
  if (btn) btn.disabled = true;
  if (hint) hint.textContent = '正在验证登录...';
  try {
    var resp = await fetch('/api/nv/auth/verify-otp', {
      method: 'POST',
      headers: getNvAuthHeaders(),
      body: JSON.stringify({ email: email, token: otp })
    });
    var data = await resp.json();
    appLog('[账号] verifyEmailOtp(' + email + ') => code=' + (data && data.code), 'i');
    if (data && data.code === 200 && data.data && data.data.token && data.data.base && data.data.base.id) {
      var acctId = String(data.data.base.id);
      var acctEmail = data.data.base.email || email;
      var acctToken = String(data.data.token);
      upsertNvAccount({ id: acctId, email: acctEmail, token: acctToken, label: label || acctEmail });
      if (document.getElementById('nvLoginOtp')) document.getElementById('nvLoginOtp').value = '';
      if (hint) hint.textContent = '登录成功：' + acctEmail + '，已自动切换为当前生效账号。';
      await checkNvAccountDetailById(acctId);
    } else {
      var msg = formatNvAuthError(data, '验证失败');
      if (hint) hint.textContent = '验证失败：' + msg;
      showToast(msg, 'error');
    }
  } catch(e) {
    if (hint) hint.textContent = '验证异常：' + e.message;
    showToast('验证异常：' + e.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function upsertNvAccount(item) {
  var store = loadNvAccountStore();
  var found = false;
  for (var i = 0; i < store.accounts.length; i++) {
    if (store.accounts[i].id === item.id) {
      store.accounts[i].email = item.email || store.accounts[i].email;
      store.accounts[i].token = item.token;
      store.accounts[i].label = item.label || store.accounts[i].label || item.email;
      store.accounts[i].updatedAt = Date.now();
      found = true;
      break;
    }
  }
  if (!found) {
    store.accounts.unshift({
      id: item.id,
      email: item.email || '',
      token: item.token,
      label: item.label || item.email || item.id,
      detailText: '',
      addedAt: Date.now(),
      updatedAt: Date.now()
    });
  }
  store.activeId = item.id;
  saveNvAccountStore(store);
  if (S.nvVoiceCache) S.nvVoiceCache = {};
  if (S.nvVerifiedRefs) S.nvVerifiedRefs = {};
  if (typeof syncSpeakerVoiceCache === 'function') syncSpeakerVoiceCache();
  if (typeof renderSettingsVoiceList === 'function') renderSettingsVoiceList();
  renderNvAccountBadge();
  renderNvAccountsUI();
}

function toggleManualNvTokenForm(forceShow) {
  var el = document.getElementById('nvManualTokenForm');
  if (!el) return;
  var show = typeof forceShow === 'boolean' ? forceShow : (el.style.display === 'none' || !el.style.display);
  el.style.display = show ? 'flex' : 'none';
}

function saveManualNvAccount() {
  var email = ((document.getElementById('nvManualEmail') || {}).value || '').trim();
  var id = ((document.getElementById('nvManualAccountId') || {}).value || '').trim();
  var token = ((document.getElementById('nvManualToken') || {}).value || '').trim();
  if (!id || !token) {
    showToast('Account ID 和 Token 不能为空', 'error');
    return;
  }
  upsertNvAccount({ id: id, email: email, token: token, label: email || id });
  toggleManualNvTokenForm(false);
  if (document.getElementById('nvManualEmail')) document.getElementById('nvManualEmail').value = '';
  if (document.getElementById('nvManualAccountId')) document.getElementById('nvManualAccountId').value = '';
  if (document.getElementById('nvManualToken')) document.getElementById('nvManualToken').value = '';
  showToast('已保存并切换到账号：' + (email || id), 'success');
  checkNvAccountDetailById(id);
}

function removeNvAccount(acctId) {
  var store = loadNvAccountStore();
  store.accounts = store.accounts.filter(function(a) { return a.id !== acctId; });
  if (store.activeId === acctId) {
    store.activeId = store.accounts.length ? store.accounts[0].id : (S.serverNvAuthAvailable ? 'server' : 'guest');
  }
  saveNvAccountStore(store);
  if (S.nvVoiceCache) S.nvVoiceCache = {};
  if (S.nvVerifiedRefs) S.nvVerifiedRefs = {};
  if (typeof syncSpeakerVoiceCache === 'function') syncSpeakerVoiceCache();
  if (typeof renderSettingsVoiceList === 'function') renderSettingsVoiceList();
  renderNvAccountBadge();
  renderNvAccountsUI();
  showToast('已移除该账号', 'info');
}

function renderNvAccountsUI() {
  var store = loadNvAccountStore();
  var act = getActiveNvAccount();
  var nameEl = document.getElementById('nvActiveName');
  var badgeEl = document.getElementById('nvActiveBadge');
  var metaEl = document.getElementById('nvActiveMeta');
  if (nameEl) nameEl.textContent = act.label;
  if (badgeEl) {
    badgeEl.textContent = act.mode === 'guest' ? '游客 /clone' : (act.mode === 'server' ? '服务端 /clone2' : '已登录 /clone2');
    badgeEl.style.background = act.mode === 'guest' ? 'var(--surface2)' : 'rgba(22,163,74,.15)';
    badgeEl.style.color = act.mode === 'guest' ? 'var(--text2)' : 'var(--green,#16a34a)';
  }
  if (metaEl) {
    if (act.mode === 'custom') {
      metaEl.textContent = 'Account ID: ' + act.id + (act.detailText ? (' · ' + act.detailText) : ' · 点击「查验额度」获取当前账号状态');
    } else if (act.mode === 'server') {
      metaEl.textContent = '使用 Cloudflare Worker 后台配置的共享账号凭据（前端不可见明文 Token）。';
    } else {
      metaEl.textContent = '游客模式每日有较严格的 IP 次数上限，建议在下方直接用邮箱验证码登录 NiceVoice 账号。';
    }
  }

  var listEl = document.getElementById('nvAccountList');
  if (!listEl) return;
  var html = '';
  if (S.serverNvAuthAvailable) {
    var isSrv = act.mode === 'server';
    html += '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px;border-radius:8px;background:var(--bg);border:1px solid ' + (isSrv ? 'var(--primary)' : 'var(--border)') + '">'
      + '<div style="min-width:0;flex:1"><div style="font-size:12px;font-weight:600">服务器共享账号' + (isSrv ? ' <span style="color:var(--primary);font-size:11px">[当前]</span>' : '') + '</div>'
      + '<div style="font-size:11px;color:var(--text2)">由 Worker Secret (NV_ACCOUNT / NV_TOKEN) 提供</div></div>'
      + '<div style="display:flex;gap:4px">'
      + (isSrv ? '' : '<button class="clear-btn" style="font-size:11px;padding:3px 8px" onclick="switchNvAccount(\\'server\\')">启用</button>')
      + '<button class="clear-btn" style="font-size:11px;padding:3px 8px" onclick="checkNvAccountDetailById(\\'server\\')">验活</button>'
      + '</div></div>';
  }
  if (!store.accounts.length) {
    html += '<div style="font-size:12px;color:var(--text2);padding:10px;text-align:center;border:1px dashed var(--border);border-radius:8px">暂无已保存的本地账号，可在上方用邮箱验证码登录或导入 JSON。</div>';
  } else {
    for (var i = 0; i < store.accounts.length; i++) {
      var a = store.accounts[i];
      var isAct = act.mode === 'custom' && act.id === a.id;
      var safeId = escHtml(a.id);
      var safeLbl = escHtml(a.label || a.email || a.id);
      var safeSub = escHtml((a.email && a.email !== a.label ? a.email + ' · ' : '') + 'ID:' + String(a.id || '').substring(0, 8) + (a.detailText ? (' · ' + a.detailText) : ''));
      html += '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px;border-radius:8px;background:var(--bg);border:1px solid ' + (isAct ? 'var(--primary)' : 'var(--border)') + '">'
        + '<div style="min-width:0;flex:1"><div style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + safeLbl + (isAct ? ' <span style="color:var(--primary);font-size:11px">[当前]</span>' : '') + '</div>'
        + '<div style="font-size:11px;color:var(--text2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + safeSub + '</div></div>'
        + '<div style="display:flex;gap:4px;flex-shrink:0">'
        + (isAct ? '' : '<button class="clear-btn" style="font-size:11px;padding:3px 8px" onclick="switchNvAccount(\\'' + safeId + '\\')">切换</button>')
        + '<button class="clear-btn" style="font-size:11px;padding:3px 8px" onclick="checkNvAccountDetailById(\\'' + safeId + '\\')">验活</button>'
        + '<button class="clear-btn" style="font-size:11px;padding:3px 8px;color:var(--red,#ef4444)" onclick="removeNvAccount(\\'' + safeId + '\\')">删除</button>'
        + '</div></div>';
    }
  }
  listEl.innerHTML = html;
}

function exportNvAccounts() {
  var store = loadNvAccountStore();
  var payload = { type: 'tts_nv_accounts_v1', exportedAt: new Date().toISOString(), activeId: store.activeId, accounts: store.accounts };
  var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'accounts_tts_' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  showToast('已导出账号列表（含登录 Token，请妥善保管）', 'success');
}

function importNvAccounts(ev) {
  var file = ev.target && ev.target.files && ev.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function() {
    try {
      var parsed = JSON.parse(reader.result);
      var list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.accounts) ? parsed.accounts : null);
      if (!list) throw new Error('JSON 格式无效');
      var store = loadNvAccountStore();
      var added = 0;
      list.forEach(function(item) {
        if (!item || !item.id || !item.token) return;
        var exists = false;
        for (var i = 0; i < store.accounts.length; i++) {
          if (store.accounts[i].id === String(item.id)) {
            store.accounts[i].token = String(item.token);
            store.accounts[i].email = item.email || store.accounts[i].email;
            store.accounts[i].label = item.label || store.accounts[i].label || item.email;
            exists = true;
            break;
          }
        }
        if (!exists) {
          store.accounts.push({
            id: String(item.id),
            email: item.email || '',
            token: String(item.token),
            label: item.label || item.email || String(item.id),
            detailText: item.detailText || '',
            addedAt: item.addedAt || Date.now(),
            updatedAt: Date.now()
          });
        }
        added++;
      });
      if (parsed && parsed.activeId) store.activeId = parsed.activeId;
      else if (store.accounts.length && store.activeId === 'guest') store.activeId = store.accounts[0].id;
      saveNvAccountStore(store);
      if (S.nvVoiceCache) S.nvVoiceCache = {};
      if (S.nvVerifiedRefs) S.nvVerifiedRefs = {};
      renderNvAccountBadge();
      renderNvAccountsUI();
      showToast('已导入 ' + added + ' 个账号配置', 'success');
    } catch(e) {
      showToast('导入失败：' + e.message, 'error');
    }
    ev.target.value = '';
  };
  reader.readAsText(file);
}

function clearNvAccounts() {
  if (!confirm('确认清空本地保存的所有 NiceVoice 账号？')) return;
  saveNvAccountStore({ activeId: S.serverNvAuthAvailable ? 'server' : 'guest', accounts: [] });
  if (S.nvVoiceCache) S.nvVoiceCache = {};
  if (S.nvVerifiedRefs) S.nvVerifiedRefs = {};
  renderNvAccountBadge();
  renderNvAccountsUI();
  showToast('已清空本地账号列表', 'info');
}

// ==================== API Status Check ====================
async function checkApiStatus() {
  try {
    var gs = await fetch('/api/glm/status');
    var gsd = await gs.json();
    S.serverGlmAvailable = !!(gsd && gsd.serverKeyAvailable);
    updateGlmStatusUI();
  } catch(ge) {}
  try {
    var nas = await fetch('/api/nv/auth-status');
    var nasd = await nas.json();
    S.serverNvAuthAvailable = !!(nasd && nasd.serverAuthAvailable);
  } catch(ne) { S.serverNvAuthAvailable = false; }
  renderNvAccountBadge();
  var titleEl = document.getElementById('navTitle');
  try {
    var resp = await fetch('/api/nv/getUploadUrl', {
      method: 'POST',
      headers: getNvAuthHeaders(),
      body: JSON.stringify({ suffix: '.wav' })
    });
    var ok = false;
    if (resp.ok) {
      var data = await resp.json();
      if ((data.data && (data.data.url || data.data.uploadUrl)) || data.code !== undefined) ok = true;
    }
    var wrapEl = document.getElementById('navTitleWrap');
    if (titleEl) {
      titleEl.textContent = ok ? 'TTS语音实验室' : 'TTS服务离线!';
      titleEl.classList.toggle('offline', !ok);
    }
    if (wrapEl) wrapEl.classList.toggle('offline', !ok);
  } catch(e) {
    var wrapEl2 = document.getElementById('navTitleWrap');
    if (titleEl) {
      titleEl.textContent = 'TTS服务离线!';
      titleEl.classList.add('offline');
    }
    if (wrapEl2) wrapEl2.classList.add('offline');
  }
}

// ==================== DOCX Processing ====================
function initDocxDragDrop() {
  var card = E.textCard;
  var overlay = E.docxDropOverlay;
  var dragCounter = 0;
  card.addEventListener('dragenter', function(e) { e.preventDefault(); e.stopPropagation(); dragCounter++; overlay.classList.add('active'); });
  card.addEventListener('dragleave', function(e) { e.preventDefault(); e.stopPropagation(); dragCounter--; if (dragCounter <= 0) { dragCounter = 0; overlay.classList.remove('active'); } });
  card.addEventListener('dragover', function(e) { e.preventDefault(); e.stopPropagation(); });
  card.addEventListener('drop', function(e) {
    e.preventDefault(); e.stopPropagation(); dragCounter = 0; overlay.classList.remove('active');
    var files = e.dataTransfer.files;
    if (files.length > 0) {
      var file = files[0];
      if (/\\.(docx|md|markdown|txt)$/i.test(file.name)) { processDocumentFile(file); }
      else if (file.type.startsWith('audio/')) { /* handled by audio zone */ }
      else { showToast('请拖入 .docx 格式的 Word 文档', 'error'); }
    }
  });
}

// v2.20: Prevent browser default navigation when dropping audio files on upload zones
function initUploadZoneDragDrop() {
  document.addEventListener('dragover', function(e) {
    var zone = e.target.closest('.upload-zone');
    if (zone) { e.preventDefault(); e.stopPropagation(); }
  });
  document.addEventListener('drop', function(e) {
    var zone = e.target.closest('.upload-zone');
    if (zone) {
      e.preventDefault(); e.stopPropagation();
      var fileInput = zone.querySelector('input[type="file"]');
      if (!fileInput) {
        var nextEl = zone.nextElementSibling;
        if (nextEl && nextEl.tagName === 'INPUT' && nextEl.type === 'file') fileInput = nextEl;
      }
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 0 && files[0].type.startsWith('audio/')) {
        if (fileInput) {
          var dt = new DataTransfer();
          dt.items.add(files[0]);
          fileInput.files = dt.files;
          fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
      } else if (files && files.length > 0) {
        showToast('请拖入音频文件', 'error');
      }
    }
  });
}

function sanitizeScriptText(raw, isMarkdown) {
  if (!raw) return '';
  var s = String(raw).replace(/\\r\\n?/g, '\\n');
  if (isMarkdown) {
    // Strip HTML tables, images, and tags
    s = s.replace(/<table[\\s\\S]*?<\\/table>/gi, '\\n');
    s = s.replace(/<img[^>]*>/gi, '');
    s = s.replace(/<[^>]+>/g, '');
    // Strip fenced code blocks
    s = s.replace(/\`\`\`[\\s\\S]*?\`\`\`/g, '\\n');
    // Strip Markdown images ![alt](url)
    s = s.replace(/!\\[[^\\]]*\\]\\([^)]*\\)/g, '');
    // Filter out Markdown table rows and horizontal rules line by line
    var mdLines = s.split('\\n').filter(function(line) {
      var t = line.trim();
      if (!t) return true;
      if (/^\\|.*\\|$/.test(t)) return false;
      if (/^\\|?[\\s:-]+\\|[\\s|:-]*$/.test(t)) return false;
      if (/^([-*_])\\1{2,}$/.test(t)) return false;
      return true;
    });
    s = mdLines.map(function(line) {
      var l = line;
      // Convert links [text](url) and [text][ref] -> text
      l = l.replace(/\\[([^\\]]+)\\]\\([^)]*\\)/g, '$1');
      l = l.replace(/\\[([^\\]]+)\\]\\[[^\\]]*\\]/g, '$1');
      // Strip inline code, bold, italic, strikethrough
      l = l.replace(/\`([^\`]*)\`/g, '$1');
      l = l.replace(/\\*\\*([^*]+)\\*\\*/g, '$1');
      l = l.replace(/__([^_]+)__/g, '$1');
      l = l.replace(/~~([^~]+)~~/g, '$1');
      l = l.replace(/(^|\\s)\\*([^*]+)\\*(?=\\s|$)/g, '$1$2');
      // Strip headings, blockquotes, list markers
      l = l.replace(/^\\s*#{1,6}\\s+/, '');
      l = l.replace(/^\\s*>\\s?/, '');
      l = l.replace(/^\\s*[-*+]\\s+/, '');
      return l;
    }).join('\\n');
  }
  // Remove emojis, variation selectors, zero-width joiners, and non-printable control chars
  try {
    s = s.replace(/[\\p{Extended_Pictographic}\\uFE0E\\uFE0F\\u200D\\u200B-\\u200F\\u202A-\\u202E]/gu, '');
  } catch(e) {
    s = s.replace(/[\\uD83C-\\uDBFF\\uDC00-\\uDFFF\\u2600-\\u27BF\\uFE0E\\uFE0F\\u200D\\u200B]/g, '');
  }
  // Normalize excessive blank lines and trim each line
  s = s.split('\\n').map(function(l) { return l.replace(/[ \\t]+/g, ' ').trim(); }).filter(function(l) { return l.length > 0; }).join('\\n');
  return s;
}

function handleDocxUpload(event) {
  var file = event.target.files[0];
  if (!file) return;
  processDocumentFile(file);
  event.target.value = '';
}

async function processDocumentFile(file) {
  var lower = (file.name || '').toLowerCase();
  if (lower.endsWith('.docx')) {
    return processDocxFile(file);
  }
  if (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.txt')) {
    var isMd = lower.endsWith('.md') || lower.endsWith('.markdown');
    appLog('[操作] 导入文档：' + file.name, 'i');
    try {
      var raw = await file.text();
      var cleaned = sanitizeScriptText(raw, isMd);
      if (!cleaned) { showToast('文档中未找到可用纯文本', 'error'); return; }
      E.textInput.value = cleaned;
      if (E.docxInfo) E.docxInfo.textContent = file.name;
      S.docxFileName = file.name.replace(/\\.(md|markdown|txt)$/i, '');
      onScriptTextInput();
      showToast('已读取纯文本（' + cleaned.length + ' 字）', 'success');
    } catch(err) {
      showToast('读取文档失败: ' + err.message, 'error');
    }
    return;
  }
  showToast('支持 .docx / .md / .txt 格式文档', 'error');
}

async function processDocxFile(file) {
  await loadJSZip();
  appLog('[操作] 导入 Word 文档：' + file.name, 'i');
  showToast('正在解析 Word 文档...', 'info');
  try {
    var arrayBuffer = await file.arrayBuffer();
    var zip = await JSZip.loadAsync(arrayBuffer);
    var docXml = await zip.file('word/document.xml').async('string');
    var parser = new DOMParser();
    var xmlDoc = parser.parseFromString(docXml, 'application/xml');
    var textParts = extractLeftColumnText(xmlDoc);
    var rawText = textParts.length > 0 ? textParts.join('\\n') : extractAllParagraphText(xmlDoc);
    var cleaned = sanitizeScriptText(rawText, false);
    if (!cleaned) { showToast('文档中未找到可用文本', 'error'); return; }
    E.textInput.value = cleaned;
    if (E.docxInfo) E.docxInfo.textContent = file.name;
    S.docxFileName = file.name.replace(/\\.docx$/i, '');
    onScriptTextInput();
    showToast('已读取文档纯文本（' + cleaned.length + ' 字）', 'success');
  } catch(err) {
    showToast('解析 Word 文档失败: ' + err.message, 'error');
  }
}

function extractXmlText(element, ns) {
  var paragraphs = element.getElementsByTagNameNS(ns, 'p');
  var lines = [];
  for (var p = 0; p < paragraphs.length; p++) {
    var runs = paragraphs[p].getElementsByTagNameNS(ns, 'r');
    var lineText = '';
    for (var r = 0; r < runs.length; r++) {
      var texts = runs[r].getElementsByTagNameNS(ns, 't');
      for (var t = 0; t < texts.length; t++) lineText += texts[t].textContent || '';
    }
    lines.push(lineText);
  }
  return lines;
}

function extractLeftColumnText(xmlDoc) {
  var ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var parts = [];
  var tables = xmlDoc.getElementsByTagNameNS(ns, 'tbl');
  for (var t = 0; t < tables.length; t++) {
    var rows = tables[t].getElementsByTagNameNS(ns, 'tr');
    for (var r = 0; r < rows.length; r++) {
      var cells = rows[r].getElementsByTagNameNS(ns, 'tc');
      if (cells.length >= 1) {
        var cellText = getCellText(cells[0], ns);
        if (cellText.trim()) parts.push(cellText.trim());
      }
    }
  }
  return parts;
}

function getCellText(tcElement, ns) {
  return extractXmlText(tcElement, ns).join('\\n');
}

function extractAllParagraphText(xmlDoc) {
  var ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var lines = extractXmlText(xmlDoc, ns);
  var filtered = [];
  for (var i = 0; i < lines.length; i++) { if (lines[i].trim()) filtered.push(lines[i].trim()); }
  return filtered.join('\\n');
}

// ==================== Config Management ====================
function formatFileTimestamp() {
  var now = new Date();
  return '' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '_' + pad2(now.getHours()) + pad2(now.getMinutes()) + pad2(now.getSeconds());
}

function downloadJsonFile(obj, filename) {
  downloadBlob(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' }), filename);
}

var DEFAULT_GENERAL_CONFIG = {
  nvWait: 16, nvMaxChars: 180, nvMaxPoll: 60,
  spBracket: true, spColon: true, spCustomPatterns: [], spBalanceThreshold: 5
};

var LLM_PROVIDER_PRESETS = {
  'builtin-glm': { apiMethod: 'openai-chat', apiUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', model: 'glm-4-flash' },
  'zhipu':       { apiMethod: 'openai-chat', apiUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', model: 'glm-4-flash' },
  'openai':      { apiMethod: 'openai-chat', apiUrl: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' },
  'deepseek':    { apiMethod: 'openai-chat', apiUrl: 'https://api.deepseek.com/chat/completions', model: 'deepseek-chat' },
  'anthropic':   { apiMethod: 'anthropic',   apiUrl: 'https://api.anthropic.com/v1/messages', model: 'claude-3-5-haiku-latest' },
  'custom':      { apiMethod: 'openai-chat', apiUrl: '', model: '' }
};

function getDefaultLlmConfig() {
  return {
    provider: 'builtin-glm',
    apiMethod: 'openai-chat',
    apiUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    model: 'glm-4-flash',
    apiKey: '',
    mode: 'fallback',
    systemPrompt: ''
  };
}

function loadConfig() {
  try {
    var saved = localStorage.getItem('ttsvoicelab_config');
    if (saved) {
      var c = JSON.parse(saved);
      var loadableExtra = { ttsRules: 1, builtinRules: 1, ttsRuleFlags: 1, pronunciationRules: 1, llmConfig: 1 };
      Object.keys(c).forEach(function(k) { if (S.config[k] !== undefined || loadableExtra[k]) S.config[k] = c[k]; });
      if (!c.configSchemaVersion || c.configSchemaVersion < 226) {
        if (!S.config.nvMaxChars || S.config.nvMaxChars === 80 || S.config.nvMaxChars === 150) S.config.nvMaxChars = 180;
        if (S.config.nvMaxChars > 200) S.config.nvMaxChars = 200;
      }
      // v2.29 migration: unify llmConfig & independent intro/outro fade
      if (!c.llmConfig || typeof c.llmConfig !== 'object') {
        var defLlm = getDefaultLlmConfig();
        if (c.glmApiKey) { defLlm.provider = 'zhipu'; defLlm.apiKey = c.glmApiKey; }
        if (c.glmPreprocess) defLlm.mode = c.glmPreprocess;
        if (c.glmSystemPrompt) defLlm.systemPrompt = c.glmSystemPrompt;
        S.config.llmConfig = defLlm;
      }
      if (c.introFadeEnabled === undefined) S.config.introFadeEnabled = (c.introOutroMode !== 'direct');
      if (c.outroFadeEnabled === undefined) S.config.outroFadeEnabled = (c.introOutroMode !== 'direct');
      if (c.introFadeMs === undefined) S.config.introFadeMs = c.introOutroFadeMs || 500;
      if (c.outroFadeMs === undefined) S.config.outroFadeMs = c.introOutroFadeMs || 500;
      S.config.configSchemaVersion = 229;
    }
  } catch(e) {}
  if (!S.config.llmConfig) S.config.llmConfig = getDefaultLlmConfig();
  ensurePronunciationRules();
  S.engine = 'nicevoice';
}

function saveConfig() {
  readConfigFromUI();
  try {
    // Strip legacy giant base64 blobs from config JSON (assets live in MEDIA_KINDS storage)
    var toSave = Object.assign({}, S.config, { bgmAudioBase64: '', introAudioBase64: '', outroAudioBase64: '' });
    localStorage.setItem('ttsvoicelab_config', JSON.stringify(toSave));
  } catch(e) {}
}

function applyConfigToUI() {
  var c = S.config;
  var el;
  el = E.cfgNvWait; if (el) el.value = c.nvWait || 16;
  el = E.cfgNvMaxChars; if (el) el.value = Math.min(200, c.nvMaxChars || 180);
  var mcb = document.getElementById('maxCharsBadge'); if (mcb) mcb.textContent = Math.min(200, c.nvMaxChars || 180);
  el = E.cfgNvMaxPoll; if (el) el.value = c.nvMaxPoll || 60;
  el = E.cfgMaxHistory; if (el) el.value = c.maxHistory || 10;
  el = E.cfgSpBracket; if (el) el.checked = c.spBracket !== false;
  el = E.cfgSpColon; if (el) el.checked = c.spColon !== false;
  el = E.cfgSpBalance; if (el) el.value = c.spBalanceThreshold || 5;
  // LLM config
  var llm = c.llmConfig || getDefaultLlmConfig();
  el = document.getElementById('cfgLlmProvider'); if (el) el.value = llm.provider || 'builtin-glm';
  el = document.getElementById('cfgLlmApiMethod'); if (el) el.value = llm.apiMethod || 'openai-chat';
  el = document.getElementById('cfgLlmApiUrl'); if (el) el.value = llm.apiUrl || '';
  el = document.getElementById('cfgLlmModel'); if (el) el.value = llm.model || '';
  el = document.getElementById('cfgGlmApiKey'); if (el) el.value = llm.apiKey || '';
  el = document.getElementById('cfgGlmPreprocess'); if (el) el.value = llm.mode || 'fallback';
  el = document.getElementById('cfgGlmSystemPrompt'); if (el) el.value = llm.systemPrompt || '';
  // Media toggles (Step 1)
  el = document.getElementById('cfgBgmEnabled'); if (el) el.checked = !!c.bgmEnabled;
  el = document.getElementById('cfgIntroEnabled'); if (el) el.checked = !!c.introEnabled;
  el = document.getElementById('cfgOutroEnabled'); if (el) el.checked = !!c.outroEnabled;
  // Intro / Outro fade (Step 2)
  el = document.getElementById('cfgIntroFadeEnabled'); if (el) el.checked = c.introFadeEnabled !== false;
  el = document.getElementById('cfgIntroFadeMs'); if (el) el.value = c.introFadeMs !== undefined ? c.introFadeMs : 500;
  el = document.getElementById('cfgOutroFadeEnabled'); if (el) el.checked = c.outroFadeEnabled !== false;
  el = document.getElementById('cfgOutroFadeMs'); if (el) el.value = c.outroFadeMs !== undefined ? c.outroFadeMs : 500;
  renderStep1MediaSelects();
  syncMediaOptionVisibility();
  syncStep2MediaBars();
  renderSpeakerPatterns();
  renderTtsRules();
  updateGlmStatusUI();
}

function readConfigFromUI() {
  var c = S.config;
  c.engine = 'nicevoice';
  if (E.cfgNvWait) c.nvWait = parseInt(E.cfgNvWait.value, 10) || 16;
  if (E.cfgNvMaxChars) c.nvMaxChars = Math.max(50, Math.min(200, parseInt(E.cfgNvMaxChars.value, 10) || 180));
  var mcb2 = document.getElementById('maxCharsBadge'); if (mcb2) mcb2.textContent = c.nvMaxChars;
  if (E.cfgNvMaxPoll) c.nvMaxPoll = parseInt(E.cfgNvMaxPoll.value, 10) || 60;
  if (E.cfgMaxHistory) c.maxHistory = Math.max(1, parseInt(E.cfgMaxHistory.value, 10) || 10);
  c.spBracket = E.cfgSpBracket ? E.cfgSpBracket.checked : true;
  c.spColon = E.cfgSpColon ? E.cfgSpColon.checked : true;
  c.spBalanceThreshold = parseInt(E.cfgSpBalance ? E.cfgSpBalance.value : 5, 10) || 5;
  // LLM config
  if (!c.llmConfig) c.llmConfig = getDefaultLlmConfig();
  var pEl = document.getElementById('cfgLlmProvider'); if (pEl) c.llmConfig.provider = pEl.value;
  var mEl = document.getElementById('cfgLlmApiMethod'); if (mEl) c.llmConfig.apiMethod = mEl.value;
  var uEl = document.getElementById('cfgLlmApiUrl'); if (uEl) c.llmConfig.apiUrl = uEl.value.trim();
  var mdEl = document.getElementById('cfgLlmModel'); if (mdEl) c.llmConfig.model = mdEl.value.trim();
  var kEl = document.getElementById('cfgGlmApiKey'); if (kEl) c.llmConfig.apiKey = kEl.value.trim();
  var pmEl = document.getElementById('cfgGlmPreprocess'); if (pmEl) c.llmConfig.mode = pmEl.value;
  var spEl = document.getElementById('cfgGlmSystemPrompt'); if (spEl) c.llmConfig.systemPrompt = spEl.value;
  // Step 1 toggles
  var bEn = document.getElementById('cfgBgmEnabled'); if (bEn) c.bgmEnabled = bEn.checked;
  var iEn = document.getElementById('cfgIntroEnabled'); if (iEn) c.introEnabled = iEn.checked;
  var oEn = document.getElementById('cfgOutroEnabled'); if (oEn) c.outroEnabled = oEn.checked;
  // Step 2 mix & fade controls
  var s2v = document.getElementById('step2VoiceVol');
  if (s2v) c.voiceVolume = Math.max(0, Math.min(1.5, (parseInt(s2v.value, 10) || 100) / 100));
  var s2b = document.getElementById('step2BgmVol');
  if (s2b) { var pct = parseInt(s2b.value, 10); if (!isNaN(pct)) c.bgmVolume = Math.pow(pct / 100, 2); }
  var s2d = document.getElementById('step2DuckDepth');
  if (s2d) { var dp = parseInt(s2d.value, 10); if (!isNaN(dp)) c.bgmDuckDepth = dp / 100; }
  var s2f = document.getElementById('step2FadeMs');
  if (s2f) c.bgmDuckFadeMs = Math.max(0, Math.min(3000, parseInt(s2f.value, 10) || 0));
  var iFade = document.getElementById('cfgIntroFadeEnabled'); if (iFade) c.introFadeEnabled = iFade.checked;
  var iMs = document.getElementById('cfgIntroFadeMs'); if (iMs) c.introFadeMs = Math.max(0, Math.min(3000, parseInt(iMs.value, 10) || 0));
  var oFade = document.getElementById('cfgOutroFadeEnabled'); if (oFade) c.outroFadeEnabled = oFade.checked;
  var oMs = document.getElementById('cfgOutroFadeMs'); if (oMs) c.outroFadeMs = Math.max(0, Math.min(3000, parseInt(oMs.value, 10) || 0));
}

// ==================== Unified Media Asset Manager (voice / bgm / intro / outro) ====================
var MEDIA_KINDS = {
  voice: { label: '音源', storageKey: 'ttsvoicelab_sources', isVoice: true },
  bgm:   { label: 'BGM',  storageKey: 'ttsvoicelab_bgms',    isVoice: false, selectId: 'step1BgmSelect',   cfgKey: 'selectedBgmId' },
  intro: { label: '片头', storageKey: 'ttsvoicelab_intros',  isVoice: false, selectId: 'step1IntroSelect', cfgKey: 'selectedIntroId' },
  outro: { label: '片尾', storageKey: 'ttsvoicelab_outros',  isVoice: false, selectId: 'step1OutroSelect', cfgKey: 'selectedOutroId' }
};
S.mediaAssets = { voice: S.audioSources, bgm: [], intro: [], outro: [] };
var _activeMediaTab = 'voice';
var _newMediaTempData = null;
var _mediaPreviewAudio = null;
var _mediaPreviewBtn = null;
var _mediaPreviewKey = '';

function getMediaList(kind) {
  if (kind === 'voice') return S.audioSources;
  if (!S.mediaAssets[kind]) S.mediaAssets[kind] = [];
  return S.mediaAssets[kind];
}

function saveMediaList(kind) {
  var meta = MEDIA_KINDS[kind];
  if (!meta) return;
  try { localStorage.setItem(meta.storageKey, JSON.stringify(getMediaList(kind))); } catch(e) { showToast('浏览器存储空间不足，保存失败', 'error'); }
}

function getSelectedMediaAsset(kind) {
  var meta = MEDIA_KINDS[kind];
  if (!meta || !meta.cfgKey) return null;
  var id = S.config[meta.cfgKey];
  var list = getMediaList(kind);
  if (id) {
    var found = list.find(function(x) { return x.id === id; });
    if (found) return found;
  }
  return null;
}

function playMediaPreview(dataUrl, key, btnEl, labelPlay, labelStop) {
  labelPlay = labelPlay || '';
  labelStop = labelStop || '';
  if (_mediaPreviewAudio && _mediaPreviewKey === key) {
    _mediaPreviewAudio.pause();
    _mediaPreviewAudio = null;
    if (_mediaPreviewBtn) _mediaPreviewBtn.innerHTML = svgIcon('play') + (labelPlay ? ' ' + labelPlay : '');
    _mediaPreviewBtn = null;
    _mediaPreviewKey = '';
    return;
  }
  if (_mediaPreviewAudio) {
    _mediaPreviewAudio.pause();
    _mediaPreviewAudio = null;
    if (_mediaPreviewBtn) _mediaPreviewBtn.innerHTML = svgIcon('play') + (_mediaPreviewBtn.dataset.playLabel ? ' ' + _mediaPreviewBtn.dataset.playLabel : '');
  }
  if (!dataUrl) { showToast('无音频数据', 'error'); return; }
  _mediaPreviewAudio = new Audio(dataUrl);
  _mediaPreviewBtn = btnEl || null;
  _mediaPreviewKey = key;
  if (btnEl) btnEl.dataset.playLabel = labelPlay;
  _mediaPreviewAudio.play().then(function() {
    if (btnEl) btnEl.innerHTML = svgIcon('pause') + (labelStop ? ' ' + labelStop : '');
  }).catch(function() { showToast('播放失败', 'error'); });
  _mediaPreviewAudio.onended = function() {
    _mediaPreviewAudio = null;
    if (btnEl) btnEl.innerHTML = svgIcon('play') + (labelPlay ? ' ' + labelPlay : '');
    _mediaPreviewBtn = null;
    _mediaPreviewKey = '';
  };
}

function previewVoice(id, btnEl) {
  var src = S.audioSources.find(function(s) { return s.id === id; });
  if (!src) return;
  playMediaPreview(src.audioBase64 || src.dataUrl, 'voice:' + id, btnEl, btnEl && btnEl.textContent.indexOf('试听') >= 0 ? '试听' : '', btnEl && btnEl.textContent.indexOf('试听') >= 0 ? '停止' : '');
}

function previewSelectedMedia(kind, btnEl) {
  var item = getSelectedMediaAsset(kind);
  if (!item) { showToast('请先选择' + MEDIA_KINDS[kind].label, 'error'); return; }
  playMediaPreview(item.audioBase64, kind + ':' + item.id, btnEl, '试听', '停止');
}

function previewMediaItem(kind, id, btnEl) {
  var item = getMediaList(kind).find(function(x) { return x.id === id; });
  if (!item) return;
  playMediaPreview(item.audioBase64 || item.dataUrl, kind + ':' + id, btnEl, '', '');
}

function loadAllMediaAssets() {
  Object.keys(MEDIA_KINDS).forEach(function(kind) {
    if (kind === 'voice') return;
    try {
      var raw = localStorage.getItem(MEDIA_KINDS[kind].storageKey);
      S.mediaAssets[kind] = raw ? JSON.parse(raw) : [];
    } catch(e) { S.mediaAssets[kind] = []; }
  });
  // Migrate legacy single base64 blobs from v2.28 config if present
  [['bgm', 'bgmAudioBase64', '已导入BGM'], ['intro', 'introAudioBase64', '已导入片头'], ['outro', 'outroAudioBase64', '已导入片尾']].forEach(function(m) {
    var kind = m[0], b64Key = m[1], defName = m[2];
    if (S.config[b64Key] && !S.mediaAssets[kind].length) {
      var item = { id: hexId(), name: defName, audioBase64: S.config[b64Key], addedAt: Date.now() };
      S.mediaAssets[kind].push(item);
      S.config[MEDIA_KINDS[kind].cfgKey] = item.id;
      S.config[b64Key] = '';
      saveMediaList(kind);
    }
  });
  renderStep1MediaSelects();
  renderSettingsMediaList();
}

function renderStep1MediaSelects() {
  ['bgm', 'intro', 'outro'].forEach(function(kind) {
    var meta = MEDIA_KINDS[kind];
    var sel = document.getElementById(meta.selectId);
    if (!sel) return;
    var list = getMediaList(kind);
    var curId = S.config[meta.cfgKey] || '';
    if (curId && !list.some(function(x) { return x.id === curId; })) {
      curId = list.length ? list[0].id : '';
      S.config[meta.cfgKey] = curId;
    }
    var html = '<option value="">-- 选择' + meta.label + ' --</option>';
    list.forEach(function(item) {
      var lbl = item.note ? (item.name + '（' + item.note + '）') : item.name;
      html += '<option value="' + escHtml(item.id) + '"' + (item.id === curId ? ' selected' : '') + '>' + escHtml(lbl) + '</option>';
    });
    sel.innerHTML = html;
  });
}

function onStep1MediaSelect(kind, id) {
  var meta = MEDIA_KINDS[kind];
  if (!meta) return;
  S.config[meta.cfgKey] = id || '';
  if (kind === 'bgm') { _decodedBgmBuffer = null; _decodedBgmSourceB64 = ''; }
  saveConfig();
  syncStep2MediaBars();
  var item = getSelectedMediaAsset(kind);
  var msg = meta.label + ' = ' + (item ? item.name : '未选择');
  appLog('[操作] 选择' + msg, 'i');
  showToast('已保存：' + msg, 'success');
}

function openMediaManager(kind) {
  kind = MEDIA_KINDS[kind] ? kind : 'voice';
  var panel = E.settingsPanel;
  if (!panel.classList.contains('open') || _currentSidePanelTab !== 'settings') {
    openSidePanel('settings');
  }
  switchSettingsSubTab('general');
  switchMediaManagerTab(kind);
  setTimeout(function() {
    var el = document.getElementById('mediaManagerGroup');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 120);
}
function openVoiceManager() { openMediaManager('voice'); }

function switchMediaManagerTab(kind) {
  _activeMediaTab = MEDIA_KINDS[kind] ? kind : 'voice';
  document.querySelectorAll('#mediaManagerTabs .sub-tab-btn').forEach(function(b) {
    b.classList.toggle('active', b.getAttribute('data-media-tab') === _activeMediaTab);
  });
  var lbl = document.getElementById('btnAddMediaLabel');
  if (lbl) lbl.textContent = '新建' + MEDIA_KINDS[_activeMediaTab].label;
  hideNewMediaForm();
  renderSettingsMediaList();
}

function showNewMediaForm() {
  var form = document.getElementById('newMediaForm');
  var nameInput = document.getElementById('newMediaName');
  var uploadText = document.getElementById('settingsUploadText');
  _newMediaTempData = null;
  if (nameInput) { nameInput.value = ''; nameInput.placeholder = MEDIA_KINDS[_activeMediaTab].label + '名称'; }
  var noteInput = document.getElementById('newMediaNote'); if (noteInput) noteInput.value = '';
  if (uploadText) uploadText.textContent = '点击上传' + MEDIA_KINDS[_activeMediaTab].label + '音频';
  if (form) form.style.display = 'block';
  if (nameInput) nameInput.focus();
}

function hideNewMediaForm() {
  var form = document.getElementById('newMediaForm');
  if (form) form.style.display = 'none';
  _newMediaTempData = null;
}

async function handleSettingsMediaUpload(event) {
  var file = event.target.files[0];
  if (!file) return;
  var uploadText = document.getElementById('settingsUploadText');
  if (uploadText) uploadText.textContent = '正在处理...';
  try {
    if (_activeMediaTab === 'voice') {
      _newMediaTempData = await processVoiceUploadFile(file);
    } else {
      var dataUrl = await new Promise(function(resolve, reject) {
        var r = new FileReader();
        r.onload = function(e) { resolve(e.target.result); };
        r.onerror = function() { reject(new Error('读取失败')); };
        r.readAsDataURL(file);
      });
      _newMediaTempData = { dataUrl: dataUrl, fileName: file.name };
    }
    var nameInput = document.getElementById('newMediaName');
    if (nameInput && !nameInput.value.trim()) nameInput.value = file.name.replace(/\\.[^.]+$/, '');
    if (uploadText) uploadText.innerHTML = svgIcon('check') + ' ' + escHtml(file.name);
  } catch(e) {
    if (uploadText) uploadText.textContent = '处理失败，请重试';
  }
  event.target.value = '';
}

function submitNewMedia() {
  if (!_newMediaTempData) { showToast('请先上传音频', 'error'); return; }
  var kind = _activeMediaTab;
  var meta = MEDIA_KINDS[kind];
  var nameEl = document.getElementById('newMediaName');
  var noteEl = document.getElementById('newMediaNote');
  var name = (nameEl && nameEl.value.trim()) || (meta.label + ' ' + (getMediaList(kind).length + 1));
  var note = noteEl ? noteEl.value.trim() : '';
  if (kind === 'voice') {
    var addedV = addAudioSource(name, _newMediaTempData);
    if (addedV && note) { addedV.note = note; saveAudioSources(); refreshAllVoiceUI(); }
  } else {
    var item = { id: hexId(), name: name, note: note, audioBase64: _newMediaTempData.dataUrl, addedAt: Date.now() };
    getMediaList(kind).push(item);
    saveMediaList(kind);
    if (!S.config[meta.cfgKey]) { S.config[meta.cfgKey] = item.id; saveConfig(); }
    renderStep1MediaSelects();
    renderSettingsMediaList();
    syncStep2MediaBars();
  }
  hideNewMediaForm();
  appLog('[操作] 新增' + meta.label + '：' + name, 'i');
  showToast('已保存：新增' + meta.label + '「' + name + '」', 'success');
}

function renderSettingsMediaList() {
  var container = document.getElementById('settingsMediaList');
  if (!container) return;
  var kind = _activeMediaTab;
  var meta = MEDIA_KINDS[kind];
  var list = getMediaList(kind);
  if (!list.length) {
    container.innerHTML = '<div style="font-size:12px;color:var(--text2);padding:6px">暂无保存的' + meta.label + '</div>';
    return;
  }
  var html = '';
  list.forEach(function(item) {
    html += '<div class="source-item">';
    html += '<span class="s-name" ondblclick="renameMediaItem(\\'' + kind + '\\', \\'' + item.id + '\\')" title="双击重命名" style="cursor:pointer">' + escHtml(item.name) + '</span>';
    if (item.note) {
      html += '<span class="media-note-text" title="' + escHtml(item.note) + '">' + escHtml(item.note) + '</span>';
    }
    if (kind === 'voice') {
      var curScopeBadge = (typeof getNvAccountScope === 'function') ? getNvAccountScope() : 'guest';
      var ok = !!(item.nvReferenceId && item.nvReferenceScope === curScopeBadge);
      var stTitle = ok ? ('当前账号音色已缓存(' + String(item.nvReferenceId).substring(0, 6) + ')') : '待当前账号训练';
      html += '<span style="display:inline-flex;align-items:center;gap:4px;margin-left:6px" title="' + escHtml(stTitle) + '"><span style="width:8px;height:8px;border-radius:50%;background:var(--' + (ok ? 'green' : 'orange') + ');display:inline-block"></span></span>';
    }
    html += '<span class="s-actions">';
    html += '<button onclick="event.stopPropagation();editMediaNote(\\'' + kind + '\\', \\'' + item.id + '\\')" title="修改备注" style="color:var(--text2)">' + svgIcon('pen') + '</button>';
    html += '<button onclick="event.stopPropagation();previewMediaItem(\\'' + kind + '\\', \\'' + item.id + '\\', this)" title="试听" style="color:var(--blue)">' + svgIcon('play') + '</button>';
    html += '<button onclick="event.stopPropagation();deleteMediaItemConfirm(\\'' + kind + '\\', \\'' + item.id + '\\')" title="删除" style="color:var(--red)">' + svgIcon('x') + '</button>';
    html += '</span></div>';
  });
  container.innerHTML = html;
}
function renderSettingsVoiceList() { if (_activeMediaTab === 'voice') renderSettingsMediaList(); }


function editMediaNote(kind, id) {
  var list = getMediaList(kind);
  var item = list.find(function(x) { return x.id === id; });
  if (!item) return;
  var nextNote = prompt('修改' + MEDIA_KINDS[kind].label + '「' + item.name + '」的备注（留空清除）：', item.note || '');
  if (nextNote === null) return;
  item.note = nextNote.trim();
  saveMediaList(kind);
  if (kind === 'voice') refreshAllVoiceUI();
  else { renderStep1MediaSelects(); renderSettingsMediaList(); syncStep2MediaBars(); }
  appLog('[操作] 修改' + MEDIA_KINDS[kind].label + '「' + item.name + '」备注：' + (item.note || '（空）'), 'i');
  showToast('已保存：' + item.name + ' 备注', 'success');
}

function renameMediaItem(kind, id) {
  var list = getMediaList(kind);
  var item = list.find(function(x) { return x.id === id; });
  if (!item) return;
  var newName = prompt('重命名' + MEDIA_KINDS[kind].label + ':', item.name);
  if (!newName || !newName.trim() || newName.trim() === item.name) return;
  item.name = newName.trim();
  saveMediaList(kind);
  if (kind === 'voice') refreshAllVoiceUI();
  else { renderStep1MediaSelects(); renderSettingsMediaList(); syncStep2MediaBars(); }
  showToast('已保存：重命名为「' + item.name + '」', 'success');
}

function deleteMediaItemConfirm(kind, id) {
  var list = getMediaList(kind);
  var item = list.find(function(x) { return x.id === id; });
  if (!item) return;
  if (!confirm('确认删除' + MEDIA_KINDS[kind].label + '「' + item.name + '」？')) return;
  if (kind === 'voice') {
    deleteAudioSource(id);
  } else {
    S.mediaAssets[kind] = list.filter(function(x) { return x.id !== id; });
    saveMediaList(kind);
    var cfgKey = MEDIA_KINDS[kind].cfgKey;
    if (S.config[cfgKey] === id) { S.config[cfgKey] = ''; saveConfig(); }
    if (kind === 'bgm') { _decodedBgmBuffer = null; _decodedBgmSourceB64 = ''; }
    renderStep1MediaSelects();
    renderSettingsMediaList();
    syncStep2MediaBars();
  }
  appLog('[操作] 删除' + MEDIA_KINDS[kind].label + '：' + item.name, 'i');
  showToast('已删除' + MEDIA_KINDS[kind].label + '「' + item.name + '」', 'info');
}

function exportMediaAssets() {
  var kind = _activeMediaTab;
  var meta = MEDIA_KINDS[kind];
  var list = getMediaList(kind);
  if (!list.length) { showToast('没有可导出的' + meta.label, 'error'); return; }
  downloadJsonFile({ version: APP_VERSION, kind: kind, items: list }, 'tts_' + kind + '_' + formatFileTimestamp() + '.json');
  showToast('已导出 ' + list.length + ' 个' + meta.label, 'success');
}

function importMediaAssets(event) {
  var file = event.target.files[0];
  if (!file) return;
  var kind = _activeMediaTab;
  var meta = MEDIA_KINDS[kind];
  var reader = new FileReader();
  reader.onload = function(e) {
    try {
      var data = JSON.parse(e.target.result);
      var arr = data.items || data.voices || (Array.isArray(data) ? data : []);
      if (!Array.isArray(arr) || !arr.length) { showToast('无效的导入文件', 'error'); return; }
      var list = getMediaList(kind);
      var imported = 0;
      arr.forEach(function(v) {
        if (!v || !v.name) return;
        if (list.some(function(x) { return x.name === v.name; })) return;
        list.push(Object.assign({ id: hexId(), addedAt: Date.now() }, v, { audioBase64: v.audioBase64 || v.dataUrl || '' }));
        imported++;
      });
      saveMediaList(kind);
      if (kind === 'voice') refreshAllVoiceUI();
      else { renderStep1MediaSelects(); renderSettingsMediaList(); syncStep2MediaBars(); }
      showToast('已导入 ' + imported + ' 个' + meta.label, 'success');
    } catch(err) { showToast('导入失败: ' + err.message, 'error'); }
  };
  reader.readAsText(file);
  event.target.value = '';
}

// ==================== Audio Source Management ====================
function saveSpeakerAssignments() {
  try { localStorage.setItem('ttsvoicelab_assignments', JSON.stringify(S.speakerAssignments)); } catch(e) {}
}

function loadSpeakerAssignments() {
  try {
    var saved = localStorage.getItem('ttsvoicelab_assignments');
    if (saved) S.speakerAssignments = JSON.parse(saved) || {};
  } catch(e) { S.speakerAssignments = {}; }
}

// v2.24 SSOT: Always resolve speakerVoiceData directly from S.audioSources
function syncSpeakerVoiceCache() {
  var validIds = {};
  for (var i = 0; i < S.audioSources.length; i++) {
    validIds[S.audioSources[i].id] = S.audioSources[i];
  }
  var changed = false;
  Object.keys(S.speakerAssignments).forEach(function(spName) {
    var srcId = S.speakerAssignments[spName];
    var src = validIds[srcId];
    if (!src) {
      delete S.speakerAssignments[spName];
      delete S.speakerVoiceData[spName];
      changed = true;
    } else {
      S.speakerVoiceData[spName] = buildVoiceDataFromSource(src);
    }
  });
  if (changed) saveSpeakerAssignments();
}

function refreshAllVoiceUI() {
  syncSpeakerVoiceCache();
  renderSettingsMediaList();
  renderSpeakerAssignmentList();
  updateGenerateBtnState();
  if (typeof updateWizardGuards === 'function') updateWizardGuards();
}

function loadAudioSources() {
  try {
    var saved = localStorage.getItem('ttsvoicelab_sources');
    if (saved) S.audioSources = JSON.parse(saved);
    S.audioSources.forEach(function(src) {
      if (src.dataUrl && !src.audioBase64) {
        src.audioBase64 = src.dataUrl;
        delete src.dataUrl;
      }
      if (!src.kkVoiceId) src.kkVoiceId = null;
      if (!src.lastSyncAt) src.lastSyncAt = null;
    });
    saveAudioSources();
  } catch(e) {}
  loadSpeakerAssignments();
  loadAllMediaAssets();
  refreshAllVoiceUI();
}

function saveAudioSources() {
  try { localStorage.setItem('ttsvoicelab_sources', JSON.stringify(S.audioSources)); } catch(e) {}
}

function buildVoiceDataFromSource(src) {
  var audioBase64 = src.audioBase64 || src.dataUrl || '';
  var base64 = audioBase64.split(',')[1] || audioBase64;
  var isMp3 = /^data:audio\\/(mpeg|mp3)/i.test(audioBase64);
  var ext = isMp3 ? '.mp3' : '.wav';
  var curScope = (typeof getNvAccountScope === 'function') ? getNvAccountScope() : 'guest';
  var scopedRefId = (src.nvReferenceId && src.nvReferenceScope === curScope) ? src.nvReferenceId : null;
  return {
    audioFile: { name: src.name + ext, dataUrl: audioBase64, base64: base64, duration: src.duration || undefined, fingerprint: src.fingerprint || '' },
    sourceId: src.id, nvReferenceId: scopedRefId, nvReferenceScope: scopedRefId ? curScope : null,
    kkVoiceId: src.kkVoiceId || null
  };
}

// v2.24: Single unified audio upload optimizer used by both Settings and Speaker Assignment
async function processVoiceUploadFile(file) {
  var dataUrl = await new Promise(function(resolve, reject) {
    var reader = new FileReader();
    reader.onload = function(e) { resolve(e.target.result); };
    reader.onerror = function() { reject(new Error('读取文件失败')); };
    reader.readAsDataURL(file);
  });
  var base64 = dataUrl.split(',')[1];
  var isOriginalMp3 = (file.type === 'audio/mpeg' || /\\.mp3$/i.test(file.name));
  try {
    var ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
    var resp = await fetch(dataUrl);
    var arrayBuffer = await resp.arrayBuffer();
    var decoded = await ctx.decodeAudioData(arrayBuffer);
    var origDuration = decoded.duration;
    if (isOriginalMp3 && origDuration <= 16.5 && file.size <= 1572864) {
      ctx.close();
      return { dataUrl: dataUrl, base64: base64, wavBlob: file, duration: origDuration, fileName: file.name };
    }
    var duration = Math.min(origDuration, 15);
    var trimSamples = Math.floor(duration * 24000);
    var channelData = decoded.getChannelData(0);
    if (trimSamples < channelData.length) channelData = channelData.slice(0, trimSamples);
    var trimBuffer = ctx.createBuffer(1, channelData.length, 24000);
    trimBuffer.copyToChannel(channelData, 0);
    var wavBlob = audioBufferToWav(trimBuffer);
    ctx.close();
    var optDataUrl = await new Promise(function(resolve) {
      var reader2 = new FileReader();
      reader2.onload = function(e) { resolve(e.target.result); };
      reader2.readAsDataURL(wavBlob);
    });
    return { dataUrl: optDataUrl, base64: optDataUrl.split(',')[1], wavBlob: wavBlob, duration: duration, fileName: file.name };
  } catch(e) {
    return { dataUrl: dataUrl, base64: base64, wavBlob: null, fileName: file.name };
  }
}

function addAudioSource(name, audioData) {
  var newSource = {
    id: hexId(),
    name: name,
    audioBase64: audioData.dataUrl,
    duration: audioData.duration || null,
    nvReferenceId: null,
    kkVoiceId: null,
    addedAt: Date.now(),
    lastSyncAt: null
  };
  S.audioSources.push(newSource);
  saveAudioSources();
  refreshAllVoiceUI();
  // v2.26.0: compute SHA-256 fingerprint & inherit cached remote refId if previously trained
  (function(targetSrc) {
    if (!targetSrc || !targetSrc.audioBase64) return;
    computeAudioFingerprint(targetSrc.audioBase64).then(function(fp) {
      if (!fp) return;
      targetSrc.fingerprint = fp;
      var curScopeAdd = getNvAccountScope();
      if (!targetSrc.nvReferenceId || targetSrc.nvReferenceScope !== curScopeAdd) {
        var cachedRef = nvFpCacheGet(fp);
        if (cachedRef) {
          targetSrc.nvReferenceId = cachedRef;
          targetSrc.nvReferenceScope = curScopeAdd;
          targetSrc.lastSyncAt = Date.now();
          appLog('[NV] 音源命中当前账号指纹缓存 refId=' + cachedRef + '（免重训）', 's');
        }
      } else {
        nvFpCacheSet(fp, targetSrc.nvReferenceId, targetSrc.name);
      }
      saveAudioSources();
      refreshAllVoiceUI();
    });
  })(newSource);
  return newSource;
}

function deleteAudioSource(id) {
  var delTarget = S.audioSources.find(function(s) { return s.id === id; });
  if (delTarget) {
    if (delTarget.fingerprint && typeof nvFpCacheDelete === 'function') nvFpCacheDelete(delTarget.fingerprint);
    if (delTarget.nvReferenceId && typeof invalidateNvRefId === 'function') invalidateNvRefId(delTarget.nvReferenceId, null);
  }
  S.audioSources = S.audioSources.filter(function(s) { return s.id !== id; });
  if (S.activeSourceId === id) S.activeSourceId = '';
  saveAudioSources();
  refreshAllVoiceUI();
  showToast('已删除音源并同步清理相关缓存', 'info');
}

// ==================== Audio Upload & Preview ====================
// These functions are kept for internal use by speaker voice handling
function handleFileUpload(event) {
  var file = event.target.files[0];
  if (!file) return;
  loadAudioFile(file);
  event.target.value = '';
}

function handleAudioDrop(event) {
  event.preventDefault();
  event.stopPropagation();
  var files = event.dataTransfer.files;
  if (files.length > 0 && files[0].type.startsWith('audio/')) {
    loadAudioFile(files[0]);
  }
}

function loadAudioFile(file) {
  var reader = new FileReader();
  reader.onload = function(e) {
    var dataUrl = e.target.result;
    var base64 = dataUrl.split(',')[1];
    // Store as temporary data (used by internal functions)
    S.newVoiceAudioData = { dataUrl: dataUrl, base64: base64, wavBlob: null, fileName: file.name };
    showToast('已加载音频: ' + file.name + '，正在优化...', 'info');
    trimAndOptimizeAudio(dataUrl, file.name);
  };
  reader.readAsDataURL(file);
}

async function trimAndOptimizeAudio(dataUrl, fileName) {
  try {
    var ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
    var resp = await fetch(dataUrl);
    var arrayBuffer = await resp.arrayBuffer();
    var decoded = await ctx.decodeAudioData(arrayBuffer);
    var duration = decoded.duration;
    var trimDuration = Math.min(duration, 15);
    var trimSamples = Math.floor(trimDuration * 24000);
    var channelData = decoded.getChannelData(0);
    if (trimSamples < channelData.length) {
      channelData = channelData.slice(0, trimSamples);
    }
    var trimBuffer = ctx.createBuffer(1, channelData.length, 24000);
    trimBuffer.copyToChannel(channelData, 0);
    var wavBlob = audioBufferToWav(trimBuffer);
    ctx.close();

    var reader2 = new FileReader();
    reader2.onload = function(ev) {
      var optDataUrl = ev.target.result;
      var optBase64 = optDataUrl.split(',')[1];
      // Update the temp voice data
      if (S.newVoiceAudioData && S.newVoiceAudioData.fileName === fileName) {
        S.newVoiceAudioData = { dataUrl: optDataUrl, base64: optBase64, wavBlob: wavBlob, fileName: fileName };
      }
      var sizeMB = (wavBlob.size / 1024 / 1024).toFixed(1);
      showToast('音频已优化（' + trimDuration.toFixed(1) + '秒，' + sizeMB + 'MB）', 'success');
    };
    reader2.readAsDataURL(wavBlob);
  } catch(err) {
    showToast('音频优化失败，使用原始文件', 'info');
  }
}

// updateAudioUI, clearAudio, switchAudioSource removed - no longer needed without Card 1

// ==================== Text Processing ====================
function updateTextStats() {
  var text = E.textInput.value;
  var chars = text.length;
  var lines = text ? text.split('\\n').length : 0;
  E.charCount.textContent = chars;
  E.lineCount.textContent = lines;
  var maxChars = Math.min(200, S.config.nvMaxChars || 180);
  // Detect speakers first
  detectSpeakers(text);
  // Split text for segment count
  if (S.speakerMode === 'multi') {
    var totalSegs = 0;
    var spSegs = splitTextBySpeakers(text, maxChars);
    for (var si = 0; si < spSegs.length; si++) totalSegs += spSegs[si].segments.length;
    E.segCount.textContent = totalSegs;
  } else {
    var segs = splitTextForTTS(text, maxChars);
    E.segCount.textContent = segs.length;
  }
}

// ==================== Speaker Detection & Parsing ====================
// v2.21: prefixes that look like labels, not speakers ("标题：" etc.), plus
// pure numbers/times ("12：", "12:30"). Only >=2 DISTINCT valid prefixes
// trigger multi-speaker mode.
var SPEAKER_META_WORDS = ['标题','备注','链接','地址','时间','日期','地点','电话','价格','原价','现价','规格','品牌','型号','注意','提示','简介','摘要','关键词','标签','正文','参考','来源','时长','大小','名称','背景','重点','卖点','成分','产地','用法','功效','保质期'];
function isMetaSpeakerName(name) {
  if (!name) return true;
  var n = name.replace(/[\\s\\d.。:：,%%，、-]+/g, '');
  if (!n) return true; // pure digits / time-like ("12:30" -> "12")
  for (var i = 0; i < SPEAKER_META_WORDS.length; i++) {
    if (n === SPEAKER_META_WORDS[i]) return true;
  }
  return false;
}
var SPEAKER_COLORS = ['#a29bfe', '#55efc4', '#74b9ff', '#fdcb6e', '#e17055', '#fd79a8', '#6c5ce7', '#00b894'];

function getSpeakerPatterns() {
  var patterns = [];
  // Built-in 【name】 pattern
  if (S.config.spBracket !== false) {
    patterns.push({ regex: /^【(.+?)】\\s*/, name: '【姓名】' });
  }
  // Built-in name: pattern
  if (S.config.spColon !== false) {
    patterns.push({ regex: /^([^\\s：:]{1,8})[：:]\\s*/, name: '姓名：' });
  }
  // Custom patterns
  var customs = S.config.spCustomPatterns || [];
  for (var ci = 0; ci < customs.length; ci++) {
    try {
      patterns.push({ regex: new RegExp(customs[ci]), name: '自定义', custom: true });
    } catch(e) {}
  }
  return patterns;
}

function detectSpeakers(text) {
  if (!text || !text.trim()) {
    S.speakerMode = 'single';
    S.detectedSpeakers = [];
    updateSpeakerUI();
    return;
  }

  var patterns = getSpeakerPatterns();
  if (patterns.length === 0) {
    S.speakerMode = 'single';
    S.detectedSpeakers = [];
    updateSpeakerUI();
    return;
  }

  var lines = text.split('\\n');
  var speakerMap = {};
  var currentSpeaker = null;
  var firstSpeakerFound = false;

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    var matched = false;

    for (var pi = 0; pi < patterns.length; pi++) {
      var match = line.match(patterns[pi].regex);
      if (match && match[1]) {
        var name = match[1].trim();
        if (name && name.length <= 8 && name.length > 0 && !isMetaSpeakerName(name)) {
          currentSpeaker = name;
          firstSpeakerFound = true;
          var content = line.replace(patterns[pi].regex, '').trim();
          if (!speakerMap[name]) speakerMap[name] = { name: name, lineCount: 0, charCount: 0, markedCount: 0, isBracket: patterns[pi].name === '【姓名】' };
          speakerMap[name].lineCount++;
          speakerMap[name].markedCount++;
          speakerMap[name].charCount += content.length;
          matched = true;
          break;
        }
      }
    }

    if (!matched && firstSpeakerFound && currentSpeaker) {
      // Line without speaker marker = continuation of previous speaker
      speakerMap[currentSpeaker].lineCount++;
      speakerMap[currentSpeaker].charCount += line.trim().length;
    }
  }

  // v2.21: colon-marked names must appear on >= 2 MARKED lines (real dialogue
  // alternates repeatedly). One-off colon prefixes are labels in normal copy
  // ("正值618大促：全场五折"), not speakers. 【bracket】names are explicit
  // intent and always qualify.
  var speakers = [];
  var allNames = Object.values(speakerMap);
  for (var qi = 0; qi < allNames.length; qi++) {
    var spq = allNames[qi];
    if (spq.isBracket || spq.markedCount >= 2) speakers.push(spq);
  }
  if (speakers.length >= 2) {
    // v2.21: >=2 distinct valid names -> genuine multi-speaker dialogue
    S.speakerMode = 'multi';
    S.detectedSpeakers = speakers;
    checkSpeakerBalance(speakers);
  } else {
    // v2.21: 0 or 1 valid names -> single mode. A single "xxx：" prefix is far
    // more likely a section label than a speaker; text stays intact and the
    // full-width colon is converted to a comma by preprocessing before TTS.
    S.speakerMode = 'single';
    S.detectedSpeakers = [];
    E.speakerWarning.style.display = 'none';
  }

  updateSpeakerUI();
}

function checkSpeakerBalance(speakers) {
  var threshold = S.config.spBalanceThreshold || 5;
  if (speakers.length < 2) return;

  // Find max and min char counts
  var maxChars = 0, minChars = Infinity, maxName = '', minName = '';
  for (var i = 0; i < speakers.length; i++) {
    if (speakers[i].charCount > maxChars) { maxChars = speakers[i].charCount; maxName = speakers[i].name; }
    if (speakers[i].charCount < minChars) { minChars = speakers[i].charCount; minName = speakers[i].name; }
  }

  if (minChars > 0 && (maxChars / minChars) > threshold) {
    E.speakerWarning.style.display = 'flex';
    E.speakerWarningText.innerHTML = '<b>' + escHtml(maxName) + '</b> 的内容量（' + maxChars + '字）远多于 <b>' + escHtml(minName) + '</b>（' + minChars + '字），比例约 ' + Math.round(maxChars / minChars) + ':1。是否忘记在后续段落中标注说话人？<div class="sw-actions"><button onclick="dismissSpeakerWarning()">我已确认，继续</button></div>';
  } else {
    E.speakerWarning.style.display = 'none';
  }
}

function dismissSpeakerWarning() {
  E.speakerWarning.style.display = 'none';
}

function updateSpeakerUI() {
  var card = E.speakerCard;
  var label = E.speakerModeLabel;

  // Always show speaker card when there's text
  card.classList.add('visible');

  if (S.speakerMode === 'multi') {
    label.textContent = S.detectedSpeakers.length + '位说话人';
    label.style.color = 'var(--green)';
    renderSpeakerAssignmentList();
  } else {
    label.textContent = '';
    renderSpeakerAssignmentList();
  }

  // Update generate button validation state
  updateGenerateBtnState();
}

function renderSpeakerAssignmentList() {
  var container = E.speakerList;
  if (!container) return;

  var html = '';
  var speakers = S.speakerMode === 'multi' ? S.detectedSpeakers : [{ name: '默认', charCount: E.textInput.value.length, lineCount: E.textInput.value.split('\\n').length }];

  var usedSourceIds = {};
  Object.keys(S.speakerAssignments).forEach(function(spName) {
    if (S.speakerAssignments[spName]) usedSourceIds[S.speakerAssignments[spName]] = spName;
  });

  for (var i = 0; i < speakers.length; i++) {
    var sp = speakers[i];
    var color = SPEAKER_COLORS[i % SPEAKER_COLORS.length];
    var assignedSource = S.speakerAssignments[sp.name] || '';

    html += '<div class="speaker-row" id="speakerRow_' + i + '">';
    html += '<span class="sp-color" style="background:' + color + '"></span>';
    html += '<span class="sp-name">' + escHtml(sp.name) + '</span>';
    if (sp.charCount !== undefined) html += '<span class="sp-stats">' + sp.charCount + '字</span>';
    html += '<select class="sp-select" data-speaker="' + escHtml(sp.name) + '" onchange="assignSpeakerVoice(this)">';
    html += '<option value="">-- 选择音源 --</option>';

    for (var j = 0; j < S.audioSources.length; j++) {
      var src = S.audioSources[j];
      if (usedSourceIds[src.id] && usedSourceIds[src.id] !== sp.name) continue;
      var sel = assignedSource === src.id ? ' selected' : '';
      var dispName = src.note ? (src.name + '（' + src.note + '）') : src.name;
      html += '<option value="' + escHtml(src.id) + '"' + sel + '>' + escHtml(dispName) + '</option>';
    }
    html += '</select>';

    if (assignedSource && S.speakerVoiceData[sp.name]) {
      html += '<button class="dl-btn" onclick="previewVoice(\\'' + escHtml(assignedSource) + '\\', this)" title="试听当前音源" style="padding:4px 8px;font-size:11px;margin:0">' + svgIcon('play') + ' 试听</button>';
    }
    html += '</div>';
  }
  container.innerHTML = html;
}

function assignSpeakerVoice(selectEl) {
  var speakerName = selectEl.getAttribute('data-speaker');
  var value = selectEl.value;
  if (value) {
    S.speakerAssignments[speakerName] = value;
  } else {
    delete S.speakerAssignments[speakerName];
    delete S.speakerVoiceData[speakerName];
  }
  saveSpeakerAssignments();
  var _asSrc = S.audioSources.find(function(s) { return s.id === value; });
  appLog('[操作] 说话人「' + speakerName + '」选择音源：' + (_asSrc ? _asSrc.name : '未分配'), 'i');
  showToast('已保存：' + speakerName + ' = ' + (_asSrc ? _asSrc.name : '未分配'), 'success');
  refreshAllVoiceUI();
}

function updateGenerateBtnState() {
  var btn = E.generateBtn;
  // Check if all speakers (including 默认 in single mode) have voices assigned
  var speakersToCheck = S.speakerMode === 'multi' ? S.detectedSpeakers : [{ name: '默认' }];
  var allAssigned = true;
  for (var i = 0; i < speakersToCheck.length; i++) {
    var sp = speakersToCheck[i];
    if (!S.speakerVoiceData[sp.name] && !S.speakerAssignments[sp.name]) {
      allAssigned = false;
      break;
    }
  }
  if (!allAssigned) {
    btn.style.opacity = '0.6';
    btn.title = '请为所有说话人分配音源';
  } else {
    btn.style.opacity = '1';
    btn.title = '';
  }
}

// ==================== Speaker-Aware Text Splitting ====================
function splitTextBySpeakers(text, maxChars) {
  // Returns array of { speaker, segments: [{text, lines, segIndex}] }
  if (!text || !text.trim()) return [];

  var patterns = getSpeakerPatterns();
  // v2.21: only names qualified by detectSpeakers may start a speaker block
  var qualifiedNames = {};
  for (var qi2 = 0; qi2 < S.detectedSpeakers.length; qi2++) qualifiedNames[S.detectedSpeakers[qi2].name] = true;
  var lines = text.split('\\n');
  var currentSpeaker = null;
  var speakerBlocks = []; // { speaker, lines: [{text, isContinuation}] }

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    var matched = false;

    for (var pi = 0; pi < patterns.length; pi++) {
      var match = line.match(patterns[pi].regex);
      if (match && match[1]) {
        var name = match[1].trim();
        if (name && name.length <= 8 && !isMetaSpeakerName(name) && qualifiedNames[name]) {
          currentSpeaker = name;
          var content = line.replace(patterns[pi].regex, '').trim();
          if (content) {
            speakerBlocks.push({ speaker: name, text: content });
          }
          matched = true;
          break;
        }
      }
    }

    if (!matched && line.trim()) {
      // Continuation of previous speaker
      if (currentSpeaker) {
        speakerBlocks.push({ speaker: currentSpeaker, text: line.trim() });
      } else {
        // No speaker context yet, treat as default
        speakerBlocks.push({ speaker: null, text: line.trim() });
      }
    }
  }

  // Group consecutive blocks of the same speaker and split by maxChars
  var result = [];
  var currentGroup = null;

  for (var bi = 0; bi < speakerBlocks.length; bi++) {
    var block = speakerBlocks[bi];
    if (!currentGroup || currentGroup.speaker !== block.speaker) {
      if (currentGroup) result.push(currentGroup);
      currentGroup = { speaker: block.speaker, rawText: block.text, lines: [block.text] };
    } else {
      currentGroup.rawText += '\\n' + block.text;
      currentGroup.lines.push(block.text);
    }
  }
  if (currentGroup) result.push(currentGroup);

  // Now split each group's text into TTS segments
  for (var gi = 0; gi < result.length; gi++) {
    var group = result[gi];
    var segs = splitTextForTTS(group.rawText, maxChars);
    group.segments = segs;
    // Tag each segment with the speaker
    for (var si = 0; si < segs.length; si++) {
      segs[si].speaker = group.speaker;
    }
  }

  return result;
}

// Speaker pattern management
function addSpeakerPattern() {
  var input = document.getElementById('newSpeakerPattern');
  var pattern = input.value.trim();
  if (!pattern) { showToast('请输入正则表达式', 'error'); return; }
  try {
    new RegExp(pattern); // validate
  } catch(e) {
    showToast('正则表达式无效: ' + e.message, 'error');
    return;
  }
  if (!S.config.spCustomPatterns) S.config.spCustomPatterns = [];
  S.config.spCustomPatterns.push(pattern);
  saveConfig();
  renderSpeakerPatterns();
  input.value = '';
  showToast('已添加自定义说话人模式', 'success');
}

function removeSpeakerPattern(idx) {
  if (S.config.spCustomPatterns) {
    S.config.spCustomPatterns.splice(idx, 1);
    saveConfig();
    renderSpeakerPatterns();
  }
}

// ==================== Number/Symbol Preprocessing ====================
function numberToChinese(numStr) {
  var num = parseInt(numStr, 10);
  if (isNaN(num)) return numStr;
  if (num === 0) return '零';
  var digits = ['零','一','二','三','四','五','六','七','八','九'];
  var units = ['','十','百','千'];

  if (num >= 100000000) {
    var yi = Math.floor(num / 100000000);
    var rem = num % 100000000;
    var result = numberToChinese(String(yi)) + '亿';
    if (rem > 0) {
      if (rem < 10000000) result += '零';
      result += numberToChinese(String(rem));
    }
    return result;
  }
  if (num >= 10000) {
    var wan = Math.floor(num / 10000);
    var rem = num % 10000;
    var result = numberToChinese(String(wan)) + '万';
    if (rem > 0) {
      if (rem < 1000) result += '零';
      result += numberToChinese(String(rem));
    }
    return result;
  }

  var result = '';
  var str = String(num);
  var len = str.length;
  var hasZero = false;
  for (var i = 0; i < len; i++) {
    var d = parseInt(str[i], 10);
    var unitIdx = len - 1 - i;
    if (d === 0) {
      hasZero = true;
    } else {
      if (hasZero) { result += '零'; hasZero = false; }
      result += digits[d] + units[unitIdx];
    }
  }
  // Special case: 10-19 should be 十... not 一十...
  if (num >= 10 && num < 20 && result.startsWith('一十')) {
    result = result.substring(1);
  }
  return result;
}

function numberToChineseYear(numStr) {
  // Read each digit individually for year-like numbers
  var digitMap = ['零','一','二','三','四','五','六','七','八','九'];
  var result = '';
  for (var i = 0; i < numStr.length; i++) {
    var d = parseInt(numStr[i], 10);
    if (!isNaN(d)) result += digitMap[d];
    else result += numStr[i];
  }
  return result;
}

// v2.21: brand/marketing terms that must NOT be read as plain cardinal numbers.
// Applied before number rules; context-anchored to avoid false hits (e.g. 价格618元).
var NV_BRAND_TERMS = [
  [/618(大促|年中|狂欢|活动|好物节|开门红|晚会|预热|爆款|专场|盛典|购物节)/g, '六一八$1'],
  [/520(告白|大促|活动|专场|盛典|礼物节)/g, '五二零$1'],
  [/双11/g, '双十一'],
  [/双12/g, '双十二'],
  [/双旦/g, '双旦']
];

// ==================== v2.29: Unified JSON Pronunciation Rules ====================
var DEFAULT_PRONUNCIATION_RULES = [
  { id: 'quote-comma', name: '引号清理', type: 'regex', enabled: true, pairs: [
    { match: '[“”„‘’「」『』]', replace: '' }
  ]},
  { id: 'brand-terms', name: '品牌词表', type: 'regex', enabled: true, pairs: [
    { match: '618(大促|活动|专场|购物节|狂欢节|预售|开门红)', replace: '六一八$1' },
    { match: '520(告白|大促|活动|专场|盛典|礼物节)', replace: '五二零$1' },
    { match: '双11', replace: '双十一' },
    { match: '双12', replace: '双十二' }
  ]},
  { id: 'num-reading', name: '数字读法（内置程序）', type: 'builtin', enabled: true, pairs: [] },
  { id: 'symbol-transit', name: '符号转读（内置程序）', type: 'builtin', enabled: true, pairs: [] },
  { id: 'colon-comma', name: '冒号转逗号', type: 'regex', enabled: true, pairs: [
    { match: '：', replace: '，' }
  ]},
  { id: 'punct-collapse', name: '标点清理（内置程序）', type: 'builtin', enabled: true, pairs: [] },
  { id: 'sentence-space', name: '句末空格', type: 'regex', enabled: true, pairs: [
    { match: '([。！？])(?=[^\\\\s。，、；：！？…,;:!?"\\x27])', replace: '$1 ' }
  ]}
];

var _rulesViewMode = 'visual';

function ensurePronunciationRules() {
  if (!Array.isArray(S.config.pronunciationRules) || !S.config.pronunciationRules.length) {
    var rules = JSON.parse(JSON.stringify(DEFAULT_PRONUNCIATION_RULES));
    // Migrate legacy flags/rules if present
    var legacyBuiltin = S.config.builtinRules || [];
    legacyBuiltin.forEach(function(lr) {
      var target = rules.find(function(r) { return r.id === lr.id; });
      if (target) {
        if (lr.enabled === false) target.enabled = false;
        if (lr.kind === 'data' && lr.pattern) target.pairs = [{ match: lr.pattern, replace: lr.replacement || '' }];
      }
    });
    var legacyUser = S.config.ttsRules || [];
    legacyUser.forEach(function(ur) {
      rules.unshift({
        id: ur.id || ('u_' + hexId()),
        name: ur.name || '自定义规则',
        type: ur.type || 'text',
        enabled: ur.enabled !== false,
        pairs: [{ match: ur.pattern || '', replace: ur.replacement || '' }]
      });
    });
    S.config.pronunciationRules = rules;
  }
  S.config.pronunciationRules.forEach(function(r) {
    if (!r.id) r.id = 'r_' + hexId();
    if (r.enabled === undefined) r.enabled = true;
    if (!Array.isArray(r.pairs)) r.pairs = [];
  });
}

function getPronunciationRule(id) {
  ensurePronunciationRules();
  return S.config.pronunciationRules.find(function(r) { return r.id === id; }) || null;
}

function isRuleEnabled(id) {
  var r = getPronunciationRule(id);
  return r ? r.enabled !== false : false;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
}

function wildcardToRegex(wc) {
  var out = '';
  for (var i = 0; i < wc.length; i++) {
    var c = wc.charAt(i);
    if (c === '*') out += '[^，。！？；、,;.!?\\n]*';
    else if (c === '?') out += '[^\\n]';
    else out += escapeRegExp(c);
  }
  return out;
}

function applySingleRule(text, rule) {
  if (!rule || rule.enabled === false || rule.type === 'llm' || rule.type === 'builtin') return text;
  var pairs = rule.pairs || [];
  for (var i = 0; i < pairs.length; i++) {
    var p = pairs[i];
    if (!p || !p.match) continue;
    try {
      var pat = rule.type === 'wildcard' ? wildcardToRegex(p.match) : (rule.type === 'text' ? escapeRegExp(p.match) : p.match);
      text = text.replace(new RegExp(pat, 'g'), p.replace !== undefined ? String(p.replace) : '');
    } catch(e) {
      console.warn('[RULE] skipped invalid pair in', rule.name, e.message);
    }
  }
  return text;
}

function applyUserTtsRules(text) {
  ensurePronunciationRules();
  var skipIds = { 'quote-comma': 1, 'brand-terms': 1, 'colon-comma': 1, 'sentence-space': 1 };
  S.config.pronunciationRules.forEach(function(r) {
    if (!skipIds[r.id]) text = applySingleRule(text, r);
  });
  return text;
}

function applyDataRule(text, rule) { return applySingleRule(text, rule); }
function getBuiltinRule(id) { return getPronunciationRule(id); }

function hasEnabledLlmRules() {
  ensurePronunciationRules();
  return S.config.pronunciationRules.some(function(r) {
    return r.type === 'llm' && r.enabled !== false && r.pairs && r.pairs.some(function(p) { return p && p.match && p.match.trim(); });
  });
}

function buildLlmRulesPrompt() {
  if (!hasEnabledLlmRules()) return '';
  var lines = [];
  S.config.pronunciationRules.forEach(function(r) {
    if (r.type !== 'llm' || r.enabled === false) return;
    (r.pairs || []).forEach(function(p) {
      if (!p || !p.match || !p.match.trim()) return;
      var desc = p.replace && p.replace.trim() ? (p.match.trim() + ' → ' + p.replace.trim()) : p.match.trim();
      lines.push((lines.length + 1) + '. ' + desc);
    });
  });
  return lines.length ? ('\\n\\n【用户自定义读音规则】以下规则优先级最高，必须严格执行，除此之外不要改动原文：\\n' + lines.join('\\n')) : '';
}

function svgIcon(n) { return '<svg class="ic" aria-hidden="true"><use href="#i-' + n + '"></use></svg>'; }
function esc4html(s) {
  return String(s === undefined || s === null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function switchRulesView(mode) {
  _rulesViewMode = mode === 'json' ? 'json' : 'visual';
  var vWrap = document.getElementById('rulesVisualWrap');
  var jWrap = document.getElementById('rulesJsonWrap');
  var bV = document.getElementById('btnRulesVisual');
  var bJ = document.getElementById('btnRulesJson');
  if (vWrap) vWrap.style.display = _rulesViewMode === 'visual' ? '' : 'none';
  if (jWrap) jWrap.style.display = _rulesViewMode === 'json' ? '' : 'none';
  if (bV) bV.classList.toggle('active', _rulesViewMode === 'visual');
  if (bJ) bJ.classList.toggle('active', _rulesViewMode === 'json');
  if (_rulesViewMode === 'json') syncRulesJsonEditor();
  else renderTtsRules();
}

function syncRulesJsonEditor() {
  ensurePronunciationRules();
  var ed = document.getElementById('rulesJsonEditor');
  var err = document.getElementById('rulesJsonError');
  if (ed) ed.value = JSON.stringify(S.config.pronunciationRules, null, 2);
  if (err) err.style.display = 'none';
}

function applyRulesJsonSource() {
  var ed = document.getElementById('rulesJsonEditor');
  var err = document.getElementById('rulesJsonError');
  if (!ed) return;
  try {
    var parsed = JSON.parse(ed.value);
    if (!Array.isArray(parsed)) throw new Error('顶层必须是数组 []');
    parsed.forEach(function(r, idx) {
      if (!r || typeof r !== 'object') throw new Error('第 ' + (idx + 1) + ' 项必须是对象');
      if (!r.name) r.name = '规则' + (idx + 1);
      if (!r.type) r.type = 'text';
      if (!Array.isArray(r.pairs)) r.pairs = [];
      if (r.enabled === undefined) r.enabled = true;
      if (!r.id) r.id = 'r_' + hexId();
    });
    S.config.pronunciationRules = parsed;
    saveConfig();
    if (err) err.style.display = 'none';
    renderTtsRules();
    appLog('[操作] 通过 JSON 源码更新读音规则（共 ' + parsed.length + ' 条）', 'i');
    showToast('已保存：JSON 读音规则已生效', 'success');
  } catch(e) {
    if (err) { err.textContent = 'JSON 语法错误：' + e.message; err.style.display = 'block'; }
  }
}

function renderTtsRules() {
  ensurePronunciationRules();
  if (_rulesViewMode === 'json') syncRulesJsonEditor();
  var box = document.getElementById('rulesVisualList');
  if (!box) return;
  var html = '';
  S.config.pronunciationRules.forEach(function(r, ri) {
    var isBuiltin = r.type === 'builtin';
    html += '<div class="rule-card">';
    html += '<div class="rule-card-head">';
    html += '<input type="checkbox"' + (r.enabled !== false ? ' checked' : '') + ' onchange="updateRuleField(' + ri + ',\\'enabled\\',this.checked)">';
    html += '<input type="text" value="' + esc4html(r.name) + '" placeholder="规则名称" onchange="updateRuleField(' + ri + ',\\'name\\',this.value)">';
    if (isBuiltin) {
      html += '<span style="font-size:10px;padding:2px 6px;border-radius:4px;background:var(--surface2);color:var(--text2)">内置程序</span>';
    } else {
      html += '<select onchange="updateRuleField(' + ri + ',\\'type\\',this.value)">'
        + '<option value="text"' + (r.type === 'text' ? ' selected' : '') + '>文本</option>'
        + '<option value="wildcard"' + (r.type === 'wildcard' ? ' selected' : '') + '>通配符</option>'
        + '<option value="regex"' + (r.type === 'regex' ? ' selected' : '') + '>正则</option>'
        + '<option value="llm"' + (r.type === 'llm' ? ' selected' : '') + '>大模型</option>'
        + '</select>';
    }
    html += '<button type="button" onclick="deletePronunciationRule(' + ri + ')" title="删除规则" style="background:none;border:none;color:var(--red);cursor:pointer;padding:2px 4px">' + svgIcon('x') + '</button>';
    html += '</div>';
    if (!isBuiltin) {
      (r.pairs || []).forEach(function(p, pi) {
        html += '<div class="rule-pair-row">';
        html += '<input type="text" value="' + esc4html(p.match) + '" placeholder="' + (r.type === 'llm' ? '大模型指令或词条' : '匹配内容') + '" onchange="updateRulePair(' + ri + ',' + pi + ',\\'match\\',this.value)">';
        html += '<span class="rule-pair-arrow">→</span>';
        html += '<input type="text" value="' + esc4html(p.replace) + '" placeholder="替换为" onchange="updateRulePair(' + ri + ',' + pi + ',\\'replace\\',this.value)">';
        html += '<button type="button" onclick="removeRulePair(' + ri + ',' + pi + ')" title="删除条目" style="background:none;border:none;color:var(--text2);cursor:pointer;padding:2px">' + svgIcon('x') + '</button>';
        html += '</div>';
      });
      html += '<div style="margin-top:6px"><button type="button" onclick="addRulePair(' + ri + ')" style="background:none;border:1px dashed var(--border);color:var(--text2);border-radius:4px;padding:2px 8px;font-size:11px;cursor:pointer">+ 添加匹配对</button></div>';
    }
    html += '</div>';
  });
  box.innerHTML = html || '<div style="font-size:12px;color:var(--text2);padding:6px">暂无规则</div>';
}

function updateRuleField(ri, field, val) {
  var r = S.config.pronunciationRules[ri];
  if (!r) return;
  r[field] = val;
  saveConfig();
  if (field === 'type') renderTtsRules();
  showToast('已保存：规则「' + r.name + '」', 'success');
}

function updateRulePair(ri, pi, field, val) {
  var r = S.config.pronunciationRules[ri];
  if (!r || !r.pairs[pi]) return;
  r.pairs[pi][field] = val;
  saveConfig();
  showToast('已保存：规则「' + r.name + '」', 'success');
}

function addRulePair(ri) {
  var r = S.config.pronunciationRules[ri];
  if (!r) return;
  if (!Array.isArray(r.pairs)) r.pairs = [];
  r.pairs.push({ match: '', replace: '' });
  saveConfig();
  renderTtsRules();
}

function removeRulePair(ri, pi) {
  var r = S.config.pronunciationRules[ri];
  if (!r || !r.pairs) return;
  r.pairs.splice(pi, 1);
  saveConfig();
  renderTtsRules();
}

function addPronunciationRule() {
  ensurePronunciationRules();
  S.config.pronunciationRules.push({
    id: 'u_' + hexId(),
    name: '新规则',
    type: 'text',
    enabled: true,
    pairs: [{ match: '', replace: '' }]
  });
  saveConfig();
  renderTtsRules();
  showToast('已新增规则', 'success');
}

function deletePronunciationRule(ri) {
  var r = S.config.pronunciationRules[ri];
  if (!r) return;
  S.config.pronunciationRules.splice(ri, 1);
  saveConfig();
  renderTtsRules();
  showToast('已删除规则「' + r.name + '」', 'info');
}

function preprocessTextForTTS(text) {
  if (!text) return text;

  var result = text;
  var _origLen = text.length;

  // v2.22: user-defined rules run first (highest priority)
  result = applyUserTtsRules(result);

  // v2.22 rule quote-comma: CJK quotes -> comma. Live probes showed the
  // upstream engine silently drops “”, erasing the boundary; words inside
  // quotes then get re-segmented mid-word (“了不起”→“了 不起”).
  result = applyDataRule(result, getBuiltinRule('quote-comma'));

  // 0. v2.21: normalize look-alike symbols
  result = result.replace(/％/g, '%');
  result = result.replace(/[¥￥]\\s*(\\d+(?:\\.\\d+)?)/g, '$1元');

  // 0.5 v2.29: brand terms from unified JSON rule pairs (editable in UI/JSON)
  result = applyDataRule(result, getPronunciationRule('brand-terms'));

  if (isRuleEnabled('num-reading')) {
  // Helper for decimal/int percentage conversion
  function _pctNum(num) {
    var parts = num.split('.');
    var intPart = numberToChinese(parts[0]);
    var decPart = '';
    if (parts[1]) {
      decPart = '点';
      var digitMap = ['零','一','二','三','四','五','六','七','八','九'];
      for (var i = 0; i < parts[1].length; i++) {
        var d = parseInt(parts[1][i], 10);
        decPart += isNaN(d) ? parts[1][i] : digitMap[d];
      }
    }
    return '百分之' + intPart + decPart;
  }

  // 0.8 v2.23: Year ranges BEFORE single years (2024-2026年 -> 二零二四到二零二六年)
  result = result.replace(/(\\d{4})\\s*[-—–~～]\\s*(\\d{4})\\s*年/g, function(m, y1, y2) {
    return numberToChineseYear(y1) + '到' + numberToChineseYear(y2) + '年';
  });

  // 0.9 v2.23: Generation / era terms (80后/90后/95后/00后/10后 -> digit-by-digit)
  result = result.replace(/(\\d{2})\\s*后/g, function(m, d2) {
    return numberToChineseYear(d2) + '后';
  });

  // 1.0 v2.23: Percentage ranges (10%-20% or 10%~20% -> 百分之十到百分之二十)
  result = result.replace(/(\\d+(?:\\.\\d+)?)\\s*%\\s*[-—–~～]\\s*(\\d+(?:\\.\\d+)?)\\s*%/g, function(m, n1, n2) {
    return _pctNum(n1) + '到' + _pctNum(n2);
  });

  // 1.1 v2.23: Negative percentages (-15% / -3.5% -> 负百分之十五)
  result = result.replace(/(^|[^\\d%])-(?=\\d+(?:\\.\\d+)?\\s*%)/g, '$1负');

  // 1. Percentage patterns: X% or X.X%
  result = result.replace(/(\\d+(?:\\.\\d+)?)\\s*%/g, function(m, num) {
    return _pctNum(num);
  });

  // 1.5 v2.23: Negative numbers before units or standalone (e.g. -3.5℃, -18dB, -20)
  result = result.replace(/(^|[\\s，。！？：；、（(])-(?=\\d)/g, '$1负');

  // 2. Date patterns: X月X日
  result = result.replace(/(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*[日号]/g, function(m, month, day) {
    return numberToChinese(month) + '月' + numberToChinese(day) + '日';
  });

  // 3. Year patterns: 4-digit numbers followed by 年 (digit-by-digit reading)
  result = result.replace(/(\\d{4})\\s*年/g, function(m, year) {
    return numberToChineseYear(year) + '年';
  });

  // 3.5 v2.21: year-like numbering (届/级/款/期/季/集) also read digit-by-digit
  result = result.replace(/(\\d{3,4})(?=\\s*(届|级|款|期|季|集))/g, function(m) {
    return numberToChineseYear(m);
  });

  // 4. Phone numbers: 11 digits starting with 1 (digit-by-digit)
  result = result.replace(/1[3-9]\\d{9}/g, function(m) {
    var digitMap = ['零','一','二','三','四','五','六','七','八','九'];
    var r = '';
    for (var i = 0; i < m.length; i++) r += digitMap[parseInt(m[i], 10)];
    return r;
  });

  // 5. Decimal numbers: X.XX
  result = result.replace(/(\\d+)\\.(\\d+)/g, function(m, intPart, decPart) {
    var digitMap = ['零','一','二','三','四','五','六','七','八','九'];
    var r = numberToChinese(intPart) + '点';
    for (var i = 0; i < decPart.length; i++) {
      var d = parseInt(decPart[i], 10);
      r += isNaN(d) ? decPart[i] : digitMap[d];
    }
    return r;
  });

  // 6. Numbers with 万/亿 (keep Chinese units, convert the number part)
  result = result.replace(/(\\d+)\\s*万/g, function(m, num) {
    return numberToChinese(num) + '万';
  });
  result = result.replace(/(\\d+)\\s*亿/g, function(m, num) {
    return numberToChinese(num) + '亿';
  });

  // 7. v2.21 FIX: all remaining multi-digit numbers -> place-value reading.
  result = result.replace(/\\d{2,}/g, function(m) {
    return numberToChinese(m);
  });

  // 8. Single digits
  result = result.replace(/\\d/g, function(m) {
    var digitMap = ['零','一','二','三','四','五','六','七','八','九'];
    return digitMap[parseInt(m, 10)];
  });
  } // end num-reading

  if (isRuleEnabled('symbol-transit')) {
  // 9. Symbol disambiguation (v2.23: natural pause instead of literal '等等' or glued clauses)
  // Em dash -> comma pause
  result = result.replace(/——/g, '，');
  // Ellipsis -> comma pause (v2.23 FIX: never turn …… into literal spoken word '等等')
  result = result.replace(/……+/g, '，');
  // 顿号 → 逗号
  result = result.replace(/、/g, '，');
  // 书名号《》→ 去除（保留书名内容）
  result = result.replace(/《/g, '').replace(/》/g, '');
  // 单个破折号 — → 逗号
  result = result.replace(/—/g, '，');
  // 竖线 | → 逗号
  result = result.replace(/\\|/g, '，');
  result = result.replace(/\\.{3,}/g, '，');
  // lone ellipsis char -> comma
  result = result.replace(/…/g, '，');
  // v2.23: Slash disambiguation (100元/月 -> 每, A/B -> 或)
  result = result.replace(/([元块套个件次人份])\\s*\\/\\s*([天日周月季年小时分钟秒次人套])/g, '$1每$2');
  result = result.replace(/([A-Za-z\\u4e00-\\u9fa5])\\s*\\/\\s*([A-Za-z\\u4e00-\\u9fa5])/g, '$1或$2');
  // Tilde → 到
  result = result.replace(/～/g, '到');
  result = result.replace(/~/g, '到');
  // full-width colon -> comma
  result = applyDataRule(result, getBuiltinRule('colon-comma'));
  // Hyphen/minus in range context: X-Y人, X-Y个
  result = result.replace(/([一二三四五六七八九十百千万亿点零]+)-([一二三四五六七八九十百千万亿点零]+)([人个条只本张架辆艘间场次块元角分年天月])/g, function(m, a, b, unit) { return a + '到' + b + unit; });
  // Remaining hyphens in ranges with Chinese numbers
  result = result.replace(/([一二三四五六七八九十百千万亿点零]+)-([一二三四五六七八九十百千万亿点零]+)/g, function(m, a, b) { return a + '到' + b; });
  // Hyphen used as dash/pause
  result = result.replace(/-/g, '');
  // Multiply
  result = result.replace(/×/g, '乘');
  // Plus
  result = result.replace(/\\+/g, '加');
  // Equals
  result = result.replace(/=/g, '等于');
  // Celsius
  result = result.replace(/℃/g, '度');
  // Degree
  result = result.replace(/°/g, '度');
  } // end symbol-transit

  // v2.22 rule punct-collapse: consecutive punctuation -> keep the strongest;
  // trailing weak punctuation at line end upgrades to a period.
  if (isRuleEnabled('punct-collapse')) {
    result = result.replace(/[，、；,;]+([。！？.!？?]+)/g, '$1');
    result = result.replace(/([。！？.!？?]+)[，、；,;]+/g, '$1');
    result = result.replace(/[，、；,;]{2,}/g, function(m2) { return m2.charAt(m2.length - 1); });
    result = result.replace(/[，、；,;]+[\\s]*$/g, '。');
  }
  // v2.22 rule sentence-space: half-width space after sentence-final marks.
  // Live probe: CJK period glued to the next word produced NO pause at all
  // (engine ignores it), then re-segmented at a random spot. A space restores
  // a hard boundary (probe C1: pause landed exactly at the period).
  // Lookahead excludes whitespace (no trailing space at line/text end) and
  // following punctuation (no space between ? and !).
  result = applyDataRule(result, getBuiltinRule('sentence-space'));

  // Safety check: if preprocessing produced an empty or suspiciously short result,
  // return the original text instead
  if (!result || (result.length < 2 && _origLen > 2)) {
    console.warn('[PREPROCESS] Suspicious output: "' + result + '" from input len=' + _origLen + ', using original text');
    return text;
  }

  if (result.length !== _origLen) {
    console.log('[PREPROCESS] len ' + _origLen + '→' + result.length + ' | "' + text.substring(0,60) + '" → "' + result.substring(0,60) + '"');
  }
  return result;
}

// v2.24 SSOT: Single source of truth for GLM Key & availability across all features
function getEffectiveGlmConfig() {
  var llm = S.config.llmConfig || getDefaultLlmConfig();
  var provider = llm.provider || 'builtin-glm';
  var userKey = (llm.apiKey || '').trim();
  var usingServerKey = (provider === 'builtin-glm') && !userKey && !!S.serverGlmAvailable;
  return {
    provider: provider,
    apiMethod: llm.apiMethod || 'openai-chat',
    apiUrl: (llm.apiUrl || 'https://open.bigmodel.cn/api/paas/v4/chat/completions').trim(),
    model: (llm.model || 'glm-4-flash').trim(),
    userKey: userKey,
    hasKey: !!(userKey || usingServerKey),
    usingServerKey: usingServerKey,
    mode: llm.mode || 'fallback',
    systemPrompt: llm.systemPrompt || ''
  };
}

function onLlmProviderPresetChange() {
  var pEl = document.getElementById('cfgLlmProvider');
  if (!pEl) return;
  var preset = LLM_PROVIDER_PRESETS[pEl.value];
  if (preset && pEl.value !== 'custom') {
    var mEl = document.getElementById('cfgLlmApiMethod'); if (mEl) mEl.value = preset.apiMethod;
    var uEl = document.getElementById('cfgLlmApiUrl'); if (uEl) uEl.value = preset.apiUrl;
    var mdEl = document.getElementById('cfgLlmModel'); if (mdEl) mdEl.value = preset.model;
  }
  onGlmConfigChanged();
}

function updateGlmStatusUI() {
  var g = getEffectiveGlmConfig();
  var hintEl = document.getElementById('glmKeyStatusHint');
  if (hintEl) {
    if (g.userKey) {
      hintEl.innerHTML = '<span style="color:var(--green)">● 已配置自定义 API Key</span>（' + escHtml(g.model) + '）';
    } else if (g.usingServerKey) {
      hintEl.innerHTML = '<span style="color:var(--green)">● 已接入服务端内置 GLM-4-Flash 免费兜底</span>';
    } else {
      hintEl.innerHTML = '<span style="color:var(--orange)">○ 未配置 API Key</span>（当前供应商需填入 Key）';
    }
  }
}

function onGlmConfigChanged() {
  saveConfig();
  updateGlmStatusUI();
}

async function callGlmChat(messages) {
  var g = getEffectiveGlmConfig();
  if (!g.hasKey) throw new Error('未配置大模型 API Key');
  var resp = await fetch('/api/glm/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: g.provider,
      apiMethod: g.apiMethod,
      apiUrl: g.apiUrl,
      model: g.model,
      apiKey: g.userKey,
      messages: messages
    })
  });
  return await resp.json();
}

async function glmPreprocessText(text, forceRun) {
  var g = getEffectiveGlmConfig();
  if (!g.hasKey || (!forceRun && g.mode === 'off')) return null;

  var systemPrompt = g.systemPrompt || DEFAULT_GLM_PROMPT;
  var llmRulesBlock = buildLlmRulesPrompt();
  if (llmRulesBlock) systemPrompt = systemPrompt + llmRulesBlock;

  try {
    var data = await callGlmChat([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: text }
    ]);
    if (data.choices && data.choices[0] && data.choices[0].message) {
      var result = data.choices[0].message.content.trim();
      if (result.length < text.length * 0.3) return null;
      return result;
    }
    return null;
  } catch(e) {
    console.warn('[LLM-PREPROCESS] Error:', e.message);
    return null;
  }
}

async function testGlmApiKey() {
  saveConfig();
  var g = getEffectiveGlmConfig();
  if (!g.hasKey) { showToast('请输入大模型 API Key', 'error'); return; }
  showToast('正在测试大模型连接...', 'info');
  try {
    var data = await callGlmChat([{ role: 'user', content: '你好，请回复"连接成功"' }]);
    if (data.choices && data.choices[0]) {
      showToast(g.usingServerKey ? '服务端内置 GLM Key 连接成功' : ('模型 ' + g.model + ' 连接成功'), 'success');
    } else if (data.error) {
      showToast('API 错误: ' + (data.error.message || JSON.stringify(data.error)), 'error');
    } else {
      showToast('未知响应格式', 'error');
    }
  } catch(e) {
    showToast('连接失败: ' + e.message, 'error');
  }
}

// Enhanced preprocessTextForTTS with GLM support
async function preprocessTextForTTSSmart(text) {
  var g = getEffectiveGlmConfig();

  // Always run regex-based preprocessing first
  var regexResult = preprocessTextForTTS(text);

  if (g.mode === 'off' || !g.hasKey) {
    return regexResult;
  }

  // v2.22: with enabled GLM-semantic rules, fallback mode must consult GLM
  // even when regex handled everything (the rules may target plain words).
  if (g.mode === 'fallback' && hasEnabledLlmRules()) {
    var glmForRules = await glmPreprocessText(text);
    if (glmForRules) return glmForRules;
  }

  if (g.mode === 'fallback') {
    // Use GLM only if regex result looks same as input (no numbers/symbols were converted)
    var hasDigits = /\\d/.test(text);
    var hasSpecialSymbols = /[≥≤≠×÷@℃°%]/.test(text);
    if (!hasDigits && !hasSpecialSymbols) {
      return regexResult;  // No need for GLM
    }
    // If regex already converted everything, check quality
    var stillHasDigits = /\\d/.test(regexResult);
    if (!stillHasDigits) {
      return regexResult;  // Regex did its job
    }
    // Regex couldn't handle it fully, try GLM
  }

  // mode === 'always' or 'fallback' with unhandled content
  var glmResult = await glmPreprocessText(text);
  if (glmResult) {
    appLog('[PREPROCESS] GLM result used for text len=' + text.length, 'i');
    return glmResult;
  }

  // GLM failed, fall back to regex result
  return regexResult;
}

function renderSpeakerPatterns() {
  var container = E.speakerPatternsList;
  if (!container) return;
  var patterns = S.config.spCustomPatterns || [];
  if (patterns.length === 0) {
    container.innerHTML = '<div style="font-size:12px;color:var(--text2);padding:4px">暂无自定义模式</div>';
    return;
  }
  var html = '';
  for (var i = 0; i < patterns.length; i++) {
    html += '<div class="speaker-pattern-row">';
    html += '<input type="text" value="' + escHtml(patterns[i]) + '" readonly>';
    html += '<button class="sp-del" onclick="removeSpeakerPattern(' + i + ')">' + svgIcon('x') + '</button>';
    html += '</div>';
  }
  container.innerHTML = html;
}

// v2.22: rebuild a segment's text preserving original line boundaries.
// Lines joined with \\n; a line that lacks sentence-final punctuation gets one
// appended (or its comma upgraded), so every line ends as a prosody unit the
// upstream engine respects. Falls back to plain text when slices disagree.
// v2.23 FIX: Do NOT force '。\\n' onto every unpunctuated subtitle line!
// Unpunctuated subtitle lines (e.g. '而且连海外市场都\\n开始疯狂抢购') are mid-sentence
// wraps — forcing '。\\n' chopped sentences in half and caused severe stuttering.
// Now: preserve sentence boundaries where punctuation exists, keep commas intact,
// and join unpunctuated lines cleanly with a soft comma only when natural.
function buildLineAwareSegmentText(startPos, endPos, lineInfos, segTextPlain) {
  var parts = [];
  for (var i = 0; i < lineInfos.length; i++) {
    var li = lineInfos[i];
    if (li.endPos <= startPos || li.startPos >= endPos) continue;
    var s = Math.max(0, startPos - li.startPos);
    var e = Math.min(li.text.length, endPos - li.startPos);
    var piece = li.text.substring(s, e).trim();
    if (piece) parts.push(piece);
  }
  if (parts.length === 0) parts.push((segTextPlain || '').trim());
  var out = '';
  for (var p = 0; p < parts.length; p++) {
    var t = parts[p];
    if (!t) continue;
    var isLast = (p === parts.length - 1);
    var lastCh = t.charAt(t.length - 1);
    if (!isLast) {
      if (/[。！？!?]/.test(lastCh)) {
        // Complete sentence: keep clean sentence boundary without forced newline stutter
        out += t;
      } else if (/[，,、；;：:]/.test(lastCh)) {
        // Clause pause: keep original weak punctuation
        out += t;
      } else {
        // Unpunctuated line wrap: join smoothly (no forced period!)
        // If line looks like a complete clause (>=12 chars) and does not end with a hanging function word, add soft comma
        // v2.26.0: Never break inside a comma clause on soft newline; join seamlessly
        out += t;
      }
    } else {
      out += t;
    }
  }
  return out;
}

function splitTextForTTS(text, maxChars) {
  if (!text || !text.trim()) return [];
  maxChars = Math.max(50, Math.min(200, maxChars || 180));

  var normalized = text.replace(/\\r\\n/g, '\\n').replace(/\\r/g, '\\n');
  var originalLines = normalized.split('\\n');

  // Build merged text and track line positions (preserving blank-line paragraph breaks)
  var merged = '';
  var lineInfos = [];
  var paraBreakPoints = [];
  for (var i = 0; i < originalLines.length; i++) {
    var lineText = originalLines[i];
    var startPos = merged.length;
    if (!lineText.trim()) {
      // Blank line marks a paragraph boundary
      if (merged.length > 0) paraBreakPoints.push(merged.length);
      lineInfos.push({ text: '', startPos: startPos, endPos: startPos });
      continue;
    }
    merged += lineText;
    lineInfos.push({ text: lineText, startPos: startPos, endPos: merged.length });
  }
  if (!merged.trim()) return [];

  // Step 1: Identify true sentence boundaries ONLY (never break mid-sentence or inside a comma clause on single newline!)
  var breakPoints = [];
  for (var ci = 0; ci < merged.length; ci++) {
    var ch = merged.charAt(ci);
    if (/[。！？!?…]/.test(ch)) {
      // Consume trailing closing quotes/brackets or consecutive sentence punctuation
      var endIdx = ci + 1;
      while (endIdx < merged.length && /[。！？!?…”’」』）】\\)\\]]/.test(merged.charAt(endIdx))) {
        endIdx++;
      }
      breakPoints.push(endIdx);
      ci = endIdx - 1;
    } else if (ch === '.') {
      // Only treat ASCII period as sentence end if not inside decimals/domains/abbreviations
      var prevCh = ci > 0 ? merged.charAt(ci - 1) : '';
      var nextCh = ci + 1 < merged.length ? merged.charAt(ci + 1) : '';
      if (!/[0-9A-Za-z]/.test(nextCh) && !/[0-9]/.test(prevCh)) {
        breakPoints.push(ci + 1);
      }
    }
  }
  for (var pb = 0; pb < paraBreakPoints.length; pb++) {
    if (paraBreakPoints[pb] > 0 && paraBreakPoints[pb] < merged.length) breakPoints.push(paraBreakPoints[pb]);
  }
  breakPoints.sort(function(a, b) { return a - b; });
  var bpSeen = {};
  breakPoints = breakPoints.filter(function(bp) { if (bpSeen[bp]) return false; bpSeen[bp] = true; return true; });
  if (breakPoints.length === 0 || breakPoints[breakPoints.length - 1] !== merged.length) {
    breakPoints.push(merged.length);
  }

  var sentences = [];
  var sStart = 0;
  for (var b = 0; b < breakPoints.length; b++) {
    var bp = breakPoints[b];
    var sText = merged.substring(sStart, bp).trim();
    if (sText) {
      sentences.push({ text: sText, start: sStart, end: bp });
    }
    sStart = bp;
  }

  // Step 2: Greedily merge complete sentences up to maxChars (never splitting a sentence unless it alone exceeds maxChars)
  var segments = [];
  var currentText = '';
  var currentStart = -1;
  var currentEnd = 0;

  for (var si = 0; si < sentences.length; si++) {
    var sent = sentences[si];
    var combinedLen = currentText.length + sent.text.length;

    if (currentText && combinedLen > maxChars) {
      var lines = getLinesInRange(currentStart, currentEnd, lineInfos);
      var aware = buildLineAwareSegmentText(currentStart, currentEnd, lineInfos, currentText);
      var origT = lines.map(function(l) { return l.text; }).filter(Boolean).join('\\n') || currentText;
      segments.push({ text: aware, textPlain: currentText, origText: origT, lines: lines, segIndex: segments.length });
      currentText = sent.text;
      currentStart = sent.start;
      currentEnd = sent.end;
    } else {
      currentText = currentText ? currentText + sent.text : sent.text;
      if (currentStart < 0) currentStart = sent.start;
      currentEnd = sent.end;
    }
  }

  if (currentText.trim()) {
    var tailLines = getLinesInRange(currentStart, currentEnd, lineInfos);
    var trimmedText = currentText.trim();
    var tailAware = buildLineAwareSegmentText(currentStart, currentEnd, lineInfos, trimmedText);
    var tailOrigT = tailLines.map(function(l) { return l.text; }).filter(Boolean).join('\\n') || trimmedText;
    segments.push({ text: tailAware, textPlain: trimmedText, origText: tailOrigT, lines: tailLines, segIndex: segments.length });
  }

  // Step 3: Only if a single sentence itself exceeds maxChars, split at clause punctuation (never inside a comma clause)
  var finalSegments = [];
  for (var fi = 0; fi < segments.length; fi++) {
    var fpText = segments[fi].text || segments[fi].textPlain;
    if (fpText.length > maxChars) {
      var subSegs = splitLongSegment(fpText, maxChars, 0, [{ text: fpText, startPos: 0, endPos: fpText.length }]);
      for (var ss = 0; ss < subSegs.length; ss++) {
        if (!subSegs[ss].textPlain) subSegs[ss].textPlain = subSegs[ss].text;
        finalSegments.push(subSegs[ss]);
      }
    } else {
      if (!segments[fi].textPlain) segments[fi].textPlain = segments[fi].text;
      finalSegments.push(segments[fi]);
    }
  }

  for (var fj = 0; fj < finalSegments.length; fj++) finalSegments[fj].segIndex = fj;
  return finalSegments;
}

function splitLongSegment(text, maxChars, globalStart, lineInfos) {
  var result = [];
  // Keep original Chinese/English clause punctuation attached to each clause; never break inside a comma clause!
  var clauses = text.match(/[^，,；;：:、]+[，,；;：:、]*/g);
  if (!clauses || clauses.length === 0) clauses = [text];
  var current = '';
  for (var i = 0; i < clauses.length; i++) {
    var clause = clauses[i];
    if (current && (current.length + clause.length) > maxChars) {
      var cl = getLinesInRange(globalStart, globalStart + current.length, lineInfos);
      result.push({ text: current.trim(), textPlain: current.trim(), origText: current.trim(), lines: [{ text: current.trim() }], segIndex: result.length });
      globalStart += current.length;
      current = clause;
    } else {
      current += clause;
    }
    // Safety valve ONLY if a single punctuation-free clause itself exceeds maxChars
    while (current.length > maxChars) {
      var chunk = current.substring(0, maxChars);
      var cl2 = getLinesInRange(globalStart, globalStart + chunk.length, lineInfos);
      result.push({ text: chunk.trim(), textPlain: chunk.trim(), origText: chunk.trim(), lines: [{ text: chunk.trim() }], segIndex: result.length });
      globalStart += chunk.length;
      current = current.substring(maxChars);
    }
  }
  if (current.trim()) {
    var cl3 = getLinesInRange(globalStart, globalStart + current.length, lineInfos);
    result.push({ text: current.trim(), textPlain: current.trim(), origText: current.trim(), lines: [{ text: current.trim() }], segIndex: result.length });
  }
  return result;
}

function getLinesInRange(startPos, endPos, lineInfos) {
  var result = [];
  for (var i = 0; i < lineInfos.length; i++) {
    var li = lineInfos[i];
    if (li.endPos > startPos && li.startPos < endPos) {
      var s = Math.max(0, startPos - li.startPos);
      var e = Math.min(li.text.length, endPos - li.startPos);
      var piece = li.text.substring(s, e).trim();
      if (piece) result.push({ text: piece, lineIndex: i });
    }
  }
  return result;
}


// ==================== v2.26.0 Voice Audio Fingerprint & Remote RefID Cache ====================
var NV_FP_CACHE_KEY = 'tts_nv_fp_cache';
var NV_VERIFY_TTL_MS = 10 * 60 * 1000; // 10 min session verification cache

function nvFpCacheLoad() {
  try {
    var raw = localStorage.getItem(NV_FP_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch(e) { return {}; }
}

function nvFpCacheSave(map) {
  try { localStorage.setItem(NV_FP_CACHE_KEY, JSON.stringify(map)); } catch(e) {}
}

function nvFpCacheKey(fp) {
  return getNvAccountScope() + ':' + fp;
}

function nvFpCacheGet(fp) {
  if (!fp) return null;
  var map = nvFpCacheLoad();
  var scoped = nvFpCacheKey(fp);
  // v3.1.2: Strictly require current account-scoped key (no unscoped legacy fallback)
  if (map[scoped] && map[scoped].referenceId) return map[scoped].referenceId;
  return null;
}

function nvFpCacheSet(fp, referenceId, name) {
  if (!fp || !referenceId) return;
  var map = nvFpCacheLoad();
  map[nvFpCacheKey(fp)] = { referenceId: referenceId, name: name || '', scope: getNvAccountScope(), updatedAt: Date.now() };
  nvFpCacheSave(map);
}

function nvFpCacheDelete(fp) {
  if (!fp) return;
  var map = nvFpCacheLoad();
  var scoped = nvFpCacheKey(fp);
  var changed = false;
  if (map[scoped]) { delete map[scoped]; changed = true; }
  if (map[fp]) { delete map[fp]; changed = true; }
  if (changed) nvFpCacheSave(map);
}

// v3.1.2: Thoroughly purge a dead/expired referenceId across all local & in-memory caches
function invalidateNvRefId(refId, voiceData) {
  var scope = getNvAccountScope();
  if (S.nvVerifiedRefs) {
    if (refId) {
      delete S.nvVerifiedRefs[refId];
      delete S.nvVerifiedRefs[scope + ':' + refId];
    }
  }
  if (S.nvVoiceCache && refId) {
    Object.keys(S.nvVoiceCache).forEach(function(k) {
      if (S.nvVoiceCache[k] === refId) delete S.nvVoiceCache[k];
    });
  }
  // Purge matching entries from localStorage tts_nv_fp_cache
  var fp = (voiceData && voiceData.audioFile && voiceData.audioFile.fingerprint) || '';
  var map = nvFpCacheLoad();
  var mapChanged = false;
  if (fp) {
    var scopedKey = nvFpCacheKey(fp);
    if (map[scopedKey]) { delete map[scopedKey]; mapChanged = true; }
    if (map[fp]) { delete map[fp]; mapChanged = true; }
  }
  if (refId) {
    Object.keys(map).forEach(function(k) {
      if (map[k] && map[k].referenceId === refId) {
        delete map[k];
        mapChanged = true;
      }
    });
  }
  if (mapChanged) nvFpCacheSave(map);

  // Clear from voiceData, S.speakerVoiceData, and S.audioSources
  if (voiceData) {
    if (!refId || voiceData.nvReferenceId === refId) {
      voiceData.nvReferenceId = null;
      voiceData.nvReferenceScope = null;
    }
    if (voiceData.audioFile && (!refId || voiceData.audioFile.nvReferenceId === refId)) {
      voiceData.audioFile.nvReferenceId = null;
      voiceData.audioFile.nvReferenceScope = null;
    }
  }
  if (S.speakerVoiceData) {
    Object.keys(S.speakerVoiceData).forEach(function(sp) {
      var vd = S.speakerVoiceData[sp];
      if (!vd) return;
      if ((refId && vd.nvReferenceId === refId) || (fp && vd.audioFile && vd.audioFile.fingerprint === fp)) {
        vd.nvReferenceId = null;
        vd.nvReferenceScope = null;
        if (vd.audioFile) { vd.audioFile.nvReferenceId = null; vd.audioFile.nvReferenceScope = null; }
      }
    });
  }
  var srcChanged = false;
  if (Array.isArray(S.audioSources)) {
    for (var i = 0; i < S.audioSources.length; i++) {
      var s = S.audioSources[i];
      if ((refId && s.nvReferenceId === refId) || (fp && s.fingerprint === fp && s.nvReferenceScope === scope)) {
        s.nvReferenceId = null;
        s.nvReferenceScope = null;
        srcChanged = true;
      }
    }
  }
  if (srcChanged) {
    saveAudioSources();
    if (typeof renderSettingsVoiceList === 'function') renderSettingsVoiceList();
  }
}

async function computeAudioFingerprint(base64Str) {
  if (!base64Str) return '';
  var clean = String(base64Str);
  var commaIdx = clean.indexOf(',');
  if (commaIdx >= 0) clean = clean.substring(commaIdx + 1);
  try {
    if (window.crypto && window.crypto.subtle) {
      var bin = atob(clean);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var hashBuf = await window.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(hashBuf)).map(function(b) { return b.toString(16).padStart(2, '0'); }).join('');
    }
  } catch(e) {}
  // Fallback deterministic FNV-1a 64-bit-like hash
  var h1 = 0x811c9dc5, h2 = 0x01000193;
  for (var j = 0; j < clean.length; j += 3) {
    var c = clean.charCodeAt(j);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + j), 0x85ebca6b) >>> 0;
  }
  return 'fnv_' + clean.length + '_' + h1.toString(16) + h2.toString(16);
}

function persistRefIdForVoice(voiceData, sourceId, fp, referenceId) {
  if (!referenceId) return;
  var curScope = getNvAccountScope();
  if (voiceData) {
    voiceData.nvReferenceId = referenceId;
    voiceData.nvReferenceScope = curScope;
    if (voiceData.audioFile) {
      voiceData.audioFile.nvReferenceId = referenceId;
      voiceData.audioFile.nvReferenceScope = curScope;
      if (fp) voiceData.audioFile.fingerprint = fp;
    }
  }
  var updatedAny = false;
  for (var i = 0; i < S.audioSources.length; i++) {
    var s = S.audioSources[i];
    if ((sourceId && s.id === sourceId) || (fp && s.fingerprint && s.fingerprint === fp)) {
      s.nvReferenceId = referenceId;
      s.nvReferenceScope = curScope;
      if (fp) s.fingerprint = fp;
      s.lastSyncAt = Date.now();
      updatedAny = true;
    }
  }
  if (fp) nvFpCacheSet(fp, referenceId, (voiceData && voiceData.audioFile && voiceData.audioFile.name) || '');
  S.nvVerifiedRefs[curScope + ':' + referenceId] = Date.now();
  if (updatedAny) {
    saveAudioSources();
    renderSettingsVoiceList();
  }
}

async function nvVerifyRefIdRemote(refId) {
  if (!refId) return false;
  var curScope = getNvAccountScope();
  var scopedVerKey = curScope + ':' + refId;
  var cachedTs = S.nvVerifiedRefs[scopedVerKey];
  if (cachedTs && (Date.now() - cachedTs) < NV_VERIFY_TTL_MS) {
    appLog('[NV] 命中当前账号会话音色缓存 refId=' + refId + '（免查询/免重训）', 's');
    return true;
  }
  try {
    var resp = await fetch('/api/nv/getSyncRefStatus', {
      method: 'POST',
      headers: getNvAuthHeaders(),
      body: JSON.stringify({ referenceId: refId })
    });
    var data = await resp.json();
    if (data && data.code === 200 && data.data && data.data.error === 0) {
      S.nvVerifiedRefs[scopedVerKey] = Date.now();
      return true;
    }
  } catch(e) {}
  delete S.nvVerifiedRefs[scopedVerKey];
  delete S.nvVerifiedRefs[refId];
  return false;
}

// ==================== NiceVoice TTS Generation ====================
async function nvCloneVoice(voiceDataOrFile, forceRetrain) {
  // Accept either full voiceData object { audioFile, nvReferenceId, ... } or just audioFile
  var voiceData = voiceDataOrFile;
  var currentAudioFile = null;
  var currentNvRefId = null;
  var curScope = getNvAccountScope();

  // Detect if passed as voiceData (has .audioFile) or bare audioFile
  if (voiceData && voiceData.audioFile) {
    currentAudioFile = voiceData.audioFile;
    if (!forceRetrain) {
      if (voiceData.nvReferenceId && voiceData.nvReferenceScope === curScope) {
        currentNvRefId = voiceData.nvReferenceId;
      } else if (voiceData.audioFile.nvReferenceId && voiceData.audioFile.nvReferenceScope === curScope) {
        currentNvRefId = voiceData.audioFile.nvReferenceId;
      }
    }
  } else {
    currentAudioFile = voiceDataOrFile;
    if (!forceRetrain && voiceDataOrFile && voiceDataOrFile.nvReferenceId && voiceDataOrFile.nvReferenceScope === curScope) {
      currentNvRefId = voiceDataOrFile.nvReferenceId;
    }
  }

  if (!currentAudioFile || !currentAudioFile.base64) {
    // Even without base64, if we have a valid referenceId, try to reuse it
    if (currentNvRefId) {
      appLog('[NV] 无音频数据但有已保存的referenceId，尝试复用: ' + currentNvRefId, 'i');
      try {
        var verifyResp0 = await fetch('/api/nv/getSyncRefStatus', {
          method: 'POST',
          headers: getNvAuthHeaders(),
          body: JSON.stringify({ referenceId: currentNvRefId })
        });
        var verifyData0 = await verifyResp0.json();
        if (verifyData0.data && verifyData0.data.error === 0) {
          showToast('音色验证通过，复用已有音色', 'success');
          return currentNvRefId;
        }
      } catch(e) {}
    }
    showToast('请先分配参考音频', 'error');
    return null;
  }

  // ===== v2.26.0 Compute SHA-256 audio fingerprint & lookup cached remote refId =====
  var audioFp = (currentAudioFile && currentAudioFile.fingerprint) || '';
  if (!audioFp && currentAudioFile && currentAudioFile.base64) {
    audioFp = await computeAudioFingerprint(currentAudioFile.base64);
    currentAudioFile.fingerprint = audioFp;
  }
  var matchedSourceId = (voiceData && voiceData.sourceId) || null;
  if (forceRetrain) {
    appLog('[NV] 强制重新上传并训练音色（跳过本地与远端缓存复用）', 'w');
    if (audioFp) nvFpCacheDelete(audioFp);
    currentNvRefId = null;
  } else if (!currentNvRefId && audioFp) {
    // 1. Check S.audioSources by fingerprint (strictly matching current account scope)
    for (var fsi = 0; fsi < S.audioSources.length; fsi++) {
      if (S.audioSources[fsi].fingerprint === audioFp && S.audioSources[fsi].nvReferenceId && S.audioSources[fsi].nvReferenceScope === curScope) {
        currentNvRefId = S.audioSources[fsi].nvReferenceId;
        matchedSourceId = S.audioSources[fsi].id;
        appLog('[NV] 通过当前账号本地音源指纹匹配到 refId=' + currentNvRefId, 'i');
        break;
      }
    }
    // 2. Check global persistent fingerprint cache (tts_nv_fp_cache, strictly scoped)
    if (!currentNvRefId) {
      var fpRef = nvFpCacheGet(audioFp);
      if (fpRef) {
        currentNvRefId = fpRef;
        appLog('[NV] 通过当前账号指纹缓存匹配到 refId=' + currentNvRefId, 'i');
      }
    }
  }

  // ===== Prioritize verifying remote referenceId before any upload/training =====
  if (!forceRetrain && currentNvRefId) {
    appLog('[NV] 优先查验远端音色指纹 refId=' + currentNvRefId + '...', 'i');
    var remoteOk = await nvVerifyRefIdRemote(currentNvRefId);
    if (remoteOk) {
      persistRefIdForVoice(voiceData, matchedSourceId, audioFp, currentNvRefId);
      showToast('远端音色指纹有效，免重训直接复用', 'success');
      return currentNvRefId;
    } else {
      appLog('[NV] 远端音色指纹已失效 (refId=' + currentNvRefId + ')，将重新上传训练', 'w');
      showToast('远端音色已失效，正在重新训练...', 'info');
      invalidateNvRefId(currentNvRefId, voiceData);
      currentNvRefId = null;
    }
  }

  // ===== Full clone flow =====
  appLog('[NV] 正在上传参考音频...', 'i');
  S.nvCloneBusy = true;

  try {
    // v2.23 FIX: compute real fileSize, real audioDuration, and exact audio format (mp3 vs wav)
    var dataUrlStr = currentAudioFile.dataUrl || '';
    var isMp3 = /^data:audio\\/(mpeg|mp3)/i.test(dataUrlStr) || /\\.mp3$/i.test(currentAudioFile.name || '');
    var audioSuffix = isMp3 ? '.mp3' : '.wav';
    var audioContentType = isMp3 ? 'audio/mpeg' : 'audio/wav';
    var audioBlob = currentAudioFile.wavBlob;
    var b64Clean = (currentAudioFile.base64 || '').replace(/=+$/, '');
    var fileSize = (audioBlob && audioBlob.size) ? audioBlob.size : Math.floor(b64Clean.length * 3 / 4);
    var audioDuration = currentAudioFile.duration || 10;
    try {
      var tempCtx = new (window.AudioContext || window.webkitAudioContext)();
      var rawAb = audioBlob ? await audioBlob.arrayBuffer() : dataUrlToArrayBuffer(dataUrlStr || ('data:' + audioContentType + ';base64,' + currentAudioFile.base64));
      var tempBuf = await tempCtx.decodeAudioData(rawAb);
      audioDuration = tempBuf.duration;
      tempCtx.close();
    } catch(e) {}

    // Step 1: Get upload URL
    var resp1 = await fetch('/api/nv/getUploadUrl', {
      method: 'POST',
      headers: getNvAuthHeaders(),
      body: JSON.stringify({ suffix: audioSuffix, fileSize: fileSize, audioDuration: audioDuration })
    });
    var data1 = await resp1.json();
    appLog('[NV] getUploadUrl => ' + JSON.stringify(data1).substring(0, 500), 'i');
    if (!data1.data || (!data1.data.url && !data1.data.uploadUrl)) {
      throw new Error('获取上传地址失败: ' + JSON.stringify(data1));
    }
    var uploadUrl = data1.data.uploadUrl || data1.data.url;
    var referenceId = data1.data.referenceId || data1.data.refId;
    var filePath = data1.data.filePath || '';

    appLog('[NV] 正在上传音频文件 (' + audioSuffix + ', ' + Math.round(fileSize/1024) + 'KB, ' + audioDuration.toFixed(1) + 's)...', 'i');

    // Step 2: Upload audio to presigned URL via proxy with 3-attempt retry (v3.1.4)
    S.nvLastCloneError = '';
    S.nvLastCloneCode = null;
    var data2 = null;
    var uploadLastErr = null;
    for (var uTry = 1; uTry <= 3; uTry++) {
      try {
        var resp2 = await fetch('/api/nv-upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uploadUrl: uploadUrl, audioBase64: currentAudioFile.base64, contentType: audioContentType })
        });
        data2 = await resp2.json();
        appLog('[NV] 上传结果' + (uTry > 1 ? ('(第' + uTry + '次)') : '') + ' => ' + JSON.stringify(data2), 'i');
        if (data2 && data2.ok) break;
        uploadLastErr = new Error('上传音频失败: ' + (data2 && (data2.status || data2.error) || resp2.status));
      } catch(ue) {
        uploadLastErr = ue;
        appLog('[NV] 上传音频第 ' + uTry + ' 次异常: ' + ue.message, 'w');
      }
      if (uTry < 3) await sleep(1500 * uTry);
    }
    if (!data2 || !data2.ok) {
      throw (uploadLastErr || new Error('上传音频失败'));
    }

    appLog('[NV] 正在训练声音模型...', 'i');

    // Step 3: Save reference audio (trigger clone training) + v3.1.4 auto-reclaim slot on 70001006
    var savePayload = {
      audioPath: filePath,
      referenceId: referenceId,
      referenceName: currentAudioFile.name || 'ref_audio',
      text: '',
      fileSize: fileSize,
      audioDuration: audioDuration
    };
    var resp3 = await fetch('/api/nv/saveRefAudio2', {
      method: 'POST',
      headers: getNvAuthHeaders(),
      body: JSON.stringify(savePayload)
    });
    var data3 = await resp3.json();
    appLog('[NV] saveRefAudio2 => ' + JSON.stringify(data3).substring(0, 500), 'i');
    if (data3 && (data3.code === 70001006 || (data3.msg && data3.msg.toastZh && data3.msg.toastZh.indexOf('参考声音数量已达上限') >= 0))) {
      appLog('[NV] 云端参考声音数量已达上限 (70001006)，尝试自动清理最早闲置槽位并重试...', 'w');
      showToast('云端音色槽位已满，正在自动清理旧槽位...', 'info');
      var reclaimed = await nvReclaimOldestRemoteVoice(S._nvActiveCloneRefs || []);
      if (reclaimed) {
        var resp3b = await fetch('/api/nv/saveRefAudio2', {
          method: 'POST',
          headers: getNvAuthHeaders(),
          body: JSON.stringify(savePayload)
        });
        data3 = await resp3b.json();
        appLog('[NV] saveRefAudio2(清理后重试) => ' + JSON.stringify(data3).substring(0, 500), 'i');
      }
    }
    if (!data3 || !data3.data || !data3.data.referenceId) {
      S.nvLastCloneCode = (data3 && data3.code) || null;
      if (data3 && data3.code === 70001006) {
        throw new Error('云端参考声音数量已达上限（70001006，非会员上限 3 个），请在「设置 → 账号 → 云端音色槽位」手动删除旧音色或切换账号');
      }
      if (data3 && data3.code === 20001000) {
        throw new Error('当前账号登录态已过期（20001000），请在「设置 → 账号」重新验证登录');
      }
      throw new Error('创建声音克隆失败: ' + ((data3 && data3.msg && data3.msg.toastZh) || JSON.stringify(data3)));
    }
    referenceId = data3.data.referenceId;

    // Step 4: Poll clone status
    var maxPoll = S.config.nvMaxPoll || 60;
    for (var i = 0; i < maxPoll; i++) {
 if (S.cancelRequested) { S.nvCloneBusy = false; return null; }
      await sleep(2000);
      appLog('[NV] 训练声音模型中... (' + (i + 1) + '/' + maxPoll + ')', 'i');

      var resp4 = await fetch('/api/nv/getSyncRefStatus', {
        method: 'POST',
        headers: getNvAuthHeaders(),
        body: JSON.stringify({ referenceId: referenceId })
      });
      var data4 = await resp4.json();
      if (i % 5 === 0 || (data4.data && data4.data.error === 0)) {
        appLog('[NV] getSyncRefStatus[' + (i+1) + '] => ' + JSON.stringify(data4).substring(0, 300), 'i');
      }
      if (data4.data && data4.data.error === 0) {
        S.nvCloneBusy = false;
        persistRefIdForVoice(voiceData, matchedSourceId, audioFp, referenceId);
        showToast('声音克隆完成并已缓存指纹', 'success');
        appLog('[NV] 声音克隆同步完成并缓存指纹 refId=' + referenceId, 's');
        return referenceId;
      }
    }
    throw new Error('声音克隆超时');
  } catch(e) {
    S.nvLastCloneError = e.message;
    appLog('[NV] 克隆失败: ' + e.message, 'e');
    S.nvCloneBusy = false;
    showToast('声音克隆失败: ' + e.message, 'error');
    return null;
  }
}

// v2.18: Post-clone validation - test TTS with cloned voice to confirm it works
async function nvValidateClone(referenceId, testText) {
  try {
    var vt = testText || '测试';
    var vdata = await nvPostDirectOrProxy('/tts', { text: vt, referenceId: referenceId });
    if (vdata.code === 70002006) {
      appLog('[NV] 验证被限流，等待16s后重试', 'w');
      await sleep(16000);
      vdata = await nvPostDirectOrProxy('/tts', { text: vt, referenceId: referenceId });
    }
    if (vdata.code === 200 && vdata.data && vdata.data.taskSn) {
      appLog('[NV] 克验确认音色可用', 's');
      return true;
    }
    appLog('[NV] 克验失败: TTS code=' + vdata.code + '\\n' + JSON.stringify(vdata).substring(0, 200), 'w');
    return false;
  } catch(ve) {
    appLog('[NV] 克验异常: ' + ve.message, 'w');
    return false;
  }
}

async function nvGenerateSegment(text, referenceId, segIdx, voiceData, onRefUpdated) {
  var maxPoll = S.config.nvMaxPoll || 60;
  var retries = 0;
  var maxRetries = 3;
  var refHealed = false;

  while (retries <= maxRetries) {
    if (S.cancelRequested) {
      return null;
    }
    try {
      // v3.1.0: Respect configured ceiling (200 for guest/free, up to 1000 for paid logged-in accounts)
      var _nvAct = getActiveNvAccount();
      var _hardCap = (_nvAct.mode !== 'guest' && S.config.nvMaxChars > 200) ? Math.min(1000, S.config.nvMaxChars) : 200;
      if (text && text.length > _hardCap) {
        appLog('[NV] 警告：预处理后文本长度 ' + text.length + ' 超过上限 ' + _hardCap + ' 字，自动截断', 'w');
        text = text.substring(0, _hardCap);
      }
      S.nvLastTtsAt = Date.now();
      var reqBody = { text: text, referenceId: referenceId };
      appLog('[NV] TTS请求 text="' + text.substring(0, 80) + '" (len=' + text.length + ') refId=' + referenceId, 'i');
      var data1 = await nvPostDirectOrProxy('/tts', reqBody);
      appLog('[NV] tts => ' + JSON.stringify(data1).substring(0, 500), 'i');
      // Handle rate limit by waiting and retrying
      if (data1.code === 70002006 || (data1.msg && data1.msg.toastZh && data1.msg.toastZh.indexOf('频繁') >= 0)) {
        if (retries < maxRetries) {
          retries++;
          await sleep(16000); // Wait 16s for rate limit
          continue;
        }
        throw new Error('请求过于频繁，请稍后重试');
      }
      if (data1.code === 70001012) {
        var eGuest = new Error('今日游客配音次数已用完（70001012），请点右上角「账号」登录或切换 NiceVoice 邮箱账号后重试');
        eGuest.noRetry = true;
        eGuest.abortAll = true;
        eGuest.nvErrorCode = data1.code;
        throw eGuest;
      }
      if (data1.code === 70001006) {
        var eQuota = new Error('当前账号配额已用完（70001006），请在「设置 → 账号」切换其他账号或升级套餐');
        eQuota.noRetry = true;
        eQuota.abortAll = true;
        eQuota.nvErrorCode = data1.code;
        throw eQuota;
      }
      if (data1.code === 20001000) {
        var eExp = new Error('当前账号登录态已过期（20001000），请在「设置 → 账号」重新验证登录或切换账号');
        eExp.noRetry = true;
        eExp.abortAll = true;
        eExp.nvErrorCode = data1.code;
        throw eExp;
      }
      // v3.1.2: Auto self-healing on 80003005 (reference voice not found / expired / cross-account)
      if (data1.code === 80003005 || (data1.msg && data1.msg.toastZh && data1.msg.toastZh.indexOf('参考声音不存在') >= 0)) {
        var deadRefId = referenceId;
        invalidateNvRefId(deadRefId, voiceData);
        if (!refHealed && voiceData) {
          refHealed = true;
          appLog('[NV] 检测到参考声音不存在 (80003005, refId=' + deadRefId + ')，已清除失效缓存并自动重新训练音色...', 'w');
          showToast('音色缓存已失效，正在自动重新训练...', 'info');
          var newRefId = await nvCloneVoice(voiceData, true);
          if (newRefId) {
            referenceId = newRefId;
            if (typeof onRefUpdated === 'function') {
              try { onRefUpdated(newRefId); } catch(cbErr) {}
            }
            appLog('[NV] 音色自愈完成，新 refId=' + newRefId + '，立即重新提交合成', 's');
            continue;
          }
          var eHealFail = new Error('参考声音已失效且自动重训失败（80003005），请重新上传参考音频后重试');
          eHealFail.noRetry = true;
          throw eHealFail;
        }
        var eMissingRef = new Error('参考声音不存在（80003005），已清理失效缓存，请重试合成');
        eMissingRef.noRetry = true;
        throw eMissingRef;
      }
      if (data1.code === 70002002) {
        if (retries < 1) {
          retries++;
          appLog('[NV] 上游合成返回 70002002，3秒后重试 1 次...', 'w');
          await sleep(3000);
          continue;
        }
        var eSynthFail = new Error('上游语音合成失败（70002002），可能是该音色或账号当前异常，请重试或切换账号');
        eSynthFail.noRetry = true;
        eSynthFail.nvErrorCode = 70002002;
        throw eSynthFail;
      }
      if (!data1.data || !data1.data.taskSn) {
        var eSubmit = new Error('TTS提交失败: ' + ((data1.msg && data1.msg.toastZh) ? (data1.msg.toastZh + '（' + data1.code + '）') : JSON.stringify(data1)));
        if (data1 && data1.code) eSubmit.nvErrorCode = data1.code;
        throw eSubmit;
      }
      var taskSn = data1.data.taskSn;

      // Poll for result
      for (var p = 0; p < maxPoll; p++) {
        if (S.cancelRequested) {
          return null;
        }
        await sleep(2000);
        var data2 = await nvPostDirectOrProxy('/getItemByTaskSn', { taskSn: taskSn });
        if (p % 5 === 0 || (data2.data && data2.data.statusStr === 'success')) {
          appLog('[NV] getItemByTaskSn[' + (p+1) + '] => ' + JSON.stringify(data2).substring(0, 300), 'i');
        }
        if (data2.data && data2.data.statusStr === 'success' && (data2.data.audioUrl || data2.data.audioUrl2)) {
          // Download audio via proxy (with audioUrl2 fallback)
          var audioUrl = data2.data.audioUrl || data2.data.audioUrl2;
          var audioResp = await fetch('/api/audio-proxy?url=' + encodeURIComponent(audioUrl));
          if (!audioResp.ok && data2.data.audioUrl2 && audioUrl !== data2.data.audioUrl2) {
            audioResp = await fetch('/api/audio-proxy?url=' + encodeURIComponent(data2.data.audioUrl2));
          }
          if (!audioResp.ok) throw new Error('下载音频失败');
          var audioArrayBuffer = await audioResp.arrayBuffer();
          return new Blob([audioArrayBuffer], { type: 'audio/mpeg' });
        }
        if (data2.data && data2.data.statusStr === 'failed') {
          throw new Error('TTS生成失败');
        }
      }
      throw new Error('TTS轮询超时');
    } catch(e) {
      if (e && e.noRetry) throw e;
      retries++;
      if (retries > maxRetries) throw e;
      await sleep(2000 * retries);
    }
  }
}

async function nvGenerateAll(segments, referenceId, voiceData) {
  var waitMs = (S.config.nvWait || 16) * 1000;
  var bufIdx = 0;
  var consecutive70002002 = 0;

  for (var i = 0; i < segments.length; i++) {
    if (S.cancelRequested) {
      break;
    }

    var seg = S.segments[i];
    try {
      var rawForSeg = (S.previewEdits && S.previewEdits[i] !== undefined) ? S.previewEdits[i] : seg.text;
      var preparedText = (S.previewEdits && S.previewEdits[i] !== undefined) ? rawForSeg : await preprocessTextForTTSSmart(rawForSeg);
      var voiceKey = 'default:' + (S.speakerAssignments['默认'] || referenceId || '');
      var cachedPreview = getValidPreviewAudioCache(i, preparedText, voiceKey);
      if (cachedPreview) {
        seg.audioBlob = cachedPreview.audioBlob;
        seg.duration = cachedPreview.duration;
        seg.status = 'done';
        seg.reusedPreview = true;
        bufIdx++;
        appLog('[NV] 段' + (i+1) + '/' + S.segments.length + ' 复用 Step 2 试听缓存 (' + seg.duration.toFixed(1) + 's)，跳过重复合成', 's');
        renderSegmentTable();
        updateProgress();
        continue;
      }

      seg.status = 'submitting';
      renderSegmentTable();

      var remainWait = S.nvLastTtsAt ? Math.max(0, waitMs - (Date.now() - S.nvLastTtsAt)) : 0;
      if (remainWait > 400) {
        seg.status = 'processing';
        renderSegmentTable();
        showToast('冷却等待 ' + Math.ceil(remainWait / 1000) + '秒后继续...', 'info');
        var waitStart = Date.now();
        while (Date.now() - waitStart < remainWait && !S.cancelRequested) {
          await sleep(400);
        }
        if (S.cancelRequested) break;
      }

      appLog('[NV] 生成段' + (i+1) + '/' + S.segments.length, 'i');
      var audioBlob = await nvGenerateSegment(preparedText, referenceId, i, voiceData, function(newRef) { referenceId = newRef; if (voiceData) voiceData.nvReferenceId = newRef; });
      if (!audioBlob) {
        seg.status = 'cancelled';
        renderSegmentTable();
        continue;
      }

      // Decode & run v2.23 audio health check (auto-retry once on severe skip/stutter)
      var decodedDur = 0;
      try {
        var audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        var audioBuffer = await audioCtx.decodeAudioData(await audioBlob.arrayBuffer());
        decodedDur = audioBuffer.duration;
        if (S.config.audioHealthCheck !== false) {
          var health = checkSegmentAudioHealth(audioBuffer, preparedText);
          if (!health.ok && !S.cancelRequested) {
            appLog('[NV] 段' + (i+1) + ' 质检告警: ' + health.reason + '，等待 ' + (waitMs/1000) + 's 后自动重试 1 次...', 'w');
            var retryWaitStart = Date.now();
            while (Date.now() - retryWaitStart < waitMs && !S.cancelRequested) { await sleep(500); }
            if (!S.cancelRequested) {
              var retryBlob = await nvGenerateSegment(preparedText, referenceId, i, voiceData, function(newRef) { referenceId = newRef; if (voiceData) voiceData.nvReferenceId = newRef; });
              if (retryBlob) {
                var retryBuf = await audioCtx.decodeAudioData(await retryBlob.arrayBuffer());
                var retryHealth = checkSegmentAudioHealth(retryBuf, preparedText);
                if (retryHealth.ok || Math.abs(retryHealth.cps - 4.8) < Math.abs(health.cps - 4.8)) {
                  audioBlob = retryBlob;
                  decodedDur = retryBuf.duration;
                  appLog('[NV] 段' + (i+1) + ' 重试更佳 (cps=' + retryHealth.cps.toFixed(1) + ')', 's');
                }
              }
            }
          }
        }
        audioCtx.close();
      } catch(de) {
        decodedDur = audioBlob.size / (24000 * 2);
      }
      seg.audioBlob = audioBlob;
      seg.duration = decodedDur;

      seg.status = 'done';
      bufIdx++;
      consecutive70002002 = 0;
      appLog('[NV] 段' + (i+1) + ' OK', 's');
    } catch(e) {
      seg.status = 'error';
      seg.error = e.message;
      appLog('[NV] 段' + (i+1) + ' 失败: ' + e.message, 'e');
      if (e && e.abortAll) {
        appLog('[NV] 检测到限额/登录过期 (' + (e.nvErrorCode || '') + ')，立即熔断并停止后续分段', 'w');
        renderSegmentTable();
        updateProgress();
        if (typeof showNvQuotaModal === 'function') showNvQuotaModal(e.nvErrorCode, e.message);
        break;
      }
      if (e && e.nvErrorCode === 70002002) {
        consecutive70002002++;
        if (consecutive70002002 >= 3) {
          var cbMsg = '连续 3 段触发上游合成失败（70002002），已自动熔断以免继续空等。建议在「设置 → 账号」查验登录态、清理云端音色或切换账号后重试。';
          appLog('[NV] ' + cbMsg, 'w');
          renderSegmentTable();
          updateProgress();
          if (typeof showNvQuotaModal === 'function') showNvQuotaModal(70002002, cbMsg);
          break;
        }
      } else {
        consecutive70002002 = 0;
      }
    }
    renderSegmentTable();
    updateProgress();
  }
}

// ==================== Log Console ====================
var LOG_STORAGE_KEY = 'ttsvoicelab_logs';
var LOG_SESSION_ID = 's_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
var _sessionLogs = [];

function getLocalDateKey(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function loadStoredLogs() {
  try {
    var raw = localStorage.getItem(LOG_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch(e) { return []; }
}

function saveStoredLogs(arr) {
  try {
    if (arr.length > 3000) arr = arr.slice(arr.length - 3000);
    localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(arr));
  } catch(e) {}
}

function appLog(msg, type) {
  type = type || 'i';
  var now = new Date();
  var timeStr = pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds());
  var entry = { ts: now.getTime(), date: getLocalDateKey(now), time: timeStr, sid: LOG_SESSION_ID, type: type, msg: String(msg) };
  _sessionLogs.push(entry);
  var stored = loadStoredLogs();
  stored.push(entry);
  saveStoredLogs(stored);

  var c = document.getElementById('logBox');
  if (!c) return;
  var e = document.createElement('div');
  e.className = 'log-entry ' + type;
  e.textContent = '[' + timeStr + '] ' + msg;
  c.appendChild(e);
  c.scrollTop = c.scrollHeight;
}

function clearLogs() {
  _sessionLogs = [];
  saveStoredLogs([]);
  var c = document.getElementById('logBox');
  if (c) c.innerHTML = '';
  showToast('控制台日志已清空', 'info');
}

function exportLogs(scope) {
  var all = loadStoredLogs();
  var todayKey = getLocalDateKey(new Date());
  var filtered = all;
  if (scope === 'session') filtered = _sessionLogs.slice();
  else if (scope === 'today') filtered = all.filter(function(x) { return x.date === todayKey; });
  if (!filtered.length) { showToast('当前范围暂无可导出的日志', 'info'); return; }
  var lines = filtered.map(function(x) { return '[' + x.date + ' ' + x.time + '] [' + x.type.toUpperCase() + '] ' + x.msg; });
  var fname = 'log_tts_' + formatFileTimestamp() + '.txt';
  downloadBlob(new Blob([lines.join('\\n') + '\\n'], { type: 'text/plain;charset=utf-8' }), fname);
  showToast('已导出日志：' + fname, 'success');
}

// ==================== Main Generation Entry ====================
async function startGenerate() {
  var text = E.textInput.value.trim();
  if (!text) { showToast('请输入要合成的文本', 'error'); return; }

  // v2.24 SSOT: Refresh voice data from S.audioSources before generation
  syncSpeakerVoiceCache();
  var speakersToValidate = S.speakerMode === 'multi' ? S.detectedSpeakers : [{ name: '默认' }];
  for (var vi = 0; vi < speakersToValidate.length; vi++) {
    var spName = speakersToValidate[vi].name;
    if (!S.speakerVoiceData[spName]) {
      // Try to load from assignment
      if (S.speakerAssignments[spName]) {
        var src = S.audioSources.find(function(s) { return s.id === S.speakerAssignments[spName]; });
        if (src) {
          S.speakerVoiceData[spName] = buildVoiceDataFromSource(src);
        }
      }
      if (!S.speakerVoiceData[spName]) {
        showToast('请为说话人 "' + spName + '" 分配音源', 'error');
        return;
      }
    }
  }

  S.isGenerating = true;
  S.cancelRequested = false;
  // v2.14: previewEdits is set by applyPreviewAndGenerate, keep it through generation
  S.segments = [];
  S.segmentBuffers = [];
  S.segmentDurations = [];
  S.resultWavBlob = null;
  S.resultSrt = '';
  // Clean up previous Object URL
  if (S.resultWavUrl) { URL.revokeObjectURL(S.resultWavUrl); S.resultWavUrl = null; }
  S.downloadTimestamp = (function() {
    var now = new Date();
    return '' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + pad2(now.getHours()) + pad2(now.getMinutes()) + pad2(now.getSeconds());
  })();
  // Set project name: use docx filename if available, otherwise timestamp
  S.projectName = S.docxFileName || S.downloadTimestamp;

  var maxChars = Math.min(200, S.config.nvMaxChars || 180);

  // Build segments based on speaker mode
  if (S.speakerMode === 'multi') {
    var spGroups = splitTextBySpeakers(text, maxChars);
    // Flatten all segments from all groups, preserving speaker info
    var allSegs = [];
    for (var gi = 0; gi < spGroups.length; gi++) {
      for (var si = 0; si < spGroups[gi].segments.length; si++) {
        var seg = spGroups[gi].segments[si];
        seg.speaker = spGroups[gi].speaker;
        allSegs.push(seg);
      }
    }
    S.segments = allSegs.map(function(seg) {
      return { text: seg.text, textPlain: seg.textPlain || seg.text, origText: seg.origText || seg.text, lines: seg.lines, speaker: seg.speaker, status: 'pending', jobId: null, audioBlob: null, duration: 0, error: null };
    });
    if (S.segments.length === 0) { showToast('文本为空或无法分段', 'error'); S.isGenerating = false; return; }
    appLog('[GEN] 引擎=' + S.engine + ' maxChars=' + maxChars + ' 分段数=' + S.segments.length + ' 说话人数=' + S.detectedSpeakers.length, 'i');
    // v2.14: Check speaker alternation issues
    _alternationDismissed = false; // v2.20: reset
    checkSpeakerAlternation();
  } else {
    var segments = splitTextForTTS(text, maxChars);
    if (segments.length === 0) { showToast('文本为空或无法分段', 'error'); S.isGenerating = false; return; }
    S.segments = segments.map(function(seg) {
      return { text: seg.text, textPlain: seg.textPlain || seg.text, origText: seg.origText || seg.text, lines: seg.lines, speaker: null, status: 'pending', jobId: null, audioBlob: null, duration: 0, error: null };
    });
    appLog('[GEN] 引擎=' + S.engine + ' maxChars=' + maxChars + ' 分段数=' + segments.length, 'i');
  }

  // Update UI
  E.generateBtn.disabled = true;
  E.genBtnText.innerHTML = '<span class="spinner"></span> 合成中...';
  E.cancelBtn.style.display = 'block';
  E.progressBar.classList.add('active');
  E.progressFill.style.width = '0%';
  E.resultSection.classList.remove('active');
  renderSegmentTable();
  appLog('[任务] 开始正式合成（共 ' + S.segments.length + ' 段）', 'i');
  S.elapsedStart = Date.now();
  updateElapsed();
  S.elapsedTimer = setInterval(updateElapsed, 1000);
  E.elapsed.style.display = 'block';

  {
    // v2.21: NiceVoice is the only engine
    if (S.speakerMode === 'multi') {
      await nvMultiSpeakerGenerate();
    } else {
      var defaultVoice = S.speakerVoiceData['默认'];
      var referenceId = await nvCloneVoice(defaultVoice);
      if (referenceId) {
        defaultVoice.nvReferenceId = referenceId;
        var assignedId = S.speakerAssignments['默认'];
        if (assignedId) {
          var savedSrc = S.audioSources.find(function(s) { return s.id === assignedId; });
          if (savedSrc) { savedSrc.nvReferenceId = referenceId; savedSrc.nvReferenceScope = getNvAccountScope(); savedSrc.lastSyncAt = Date.now(); saveAudioSources(); renderSettingsVoiceList(); }
        }
      }
      if (referenceId && !S.cancelRequested) {
        await nvGenerateAll(S.segments, referenceId, defaultVoice);
      }
    }
  }

  // Done
  clearInterval(S.elapsedTimer);
  S.isGenerating = false;
  E.generateBtn.disabled = false;
  var btnLabel = svgIcon('zap') + ' 开始合成 (NiceVoice)';
  E.genBtnText.innerHTML = btnLabel;
  E.cancelBtn.style.display = 'none';
  // v2.17: Re-render segment table so cells become editable now that isGenerating=false
  renderSegmentTable();

  var successSegs = S.segments.filter(function(s) { return s.status === 'done'; });
  var failedSegs = S.segments.filter(function(s) { return s.status === 'error'; });

  if (successSegs.length === 0) {
    showToast('全部段生成失败' + (S.cancelRequested ? '（已取消）' : ''), 'error');
    return;
  }

  try { await concatenateAudio(); } catch(e) { showToast('音频拼接失败: ' + e.message, 'error'); return; }
  generateSrt();

  // Create Object URL for playback (also reused for download)
  S.resultWavUrl = URL.createObjectURL(S.resultWavBlob);
  E.resultAudio.src = S.resultWavUrl;
  E.resultSection.classList.add('active');
  // v2.14: Clear previewEdits after successful generation
  S.previewEdits = null;
  // v2.14: Show metadata generation card
  if (E.metadataCard) E.metadataCard.style.display = 'block';
  // v2.17: Final re-render to ensure all segments are editable
  renderSegmentTable();

  addHistory({
    text: text.substring(0, 200),
    engine: S.engine,
    segments: S.segments.length,
    success: successSegs.length,
    failed: failedSegs.length,
    date: new Date().toLocaleString('zh-CN'),
    timestamp: Date.now(),
    projectName: S.projectName
  });

  if (failedSegs.length > 0) {
    showToast('部分段生成失败 (' + failedSegs.length + '/' + S.segments.length + ')，已生成可用部分', 'error');
  } else {
    showToast('合成完成！共 ' + successSegs.length + ' 段' + (S.speakerMode === 'multi' ? '（' + S.detectedSpeakers.length + '位说话人）' : ''), 'success');
  }
}

// ==================== Multi-Speaker Generation Flows ====================
async function nvMultiSpeakerGenerate() {
  // Clone voices for each speaker first
  var speakerRefIds = {};
  S._nvActiveCloneRefs = [];
  for (var si = 0; si < S.detectedSpeakers.length; si++) {
    var sp = S.detectedSpeakers[si];
    var voiceData = S.speakerVoiceData[sp.name];
    if (!voiceData) { appLog('[NV] 说话人 ' + sp.name + ' 未分配音源', 'e'); continue; }

    appLog('[NV] 克隆说话人: ' + sp.name, 'i');
    var refId = await nvCloneVoice(voiceData);
    if (S.cancelRequested) { S._nvActiveCloneRefs = []; return; }
    if (!refId) {
      var failReason = S.nvLastCloneError || ('说话人 ' + sp.name + ' 克隆失败');
      appLog('[NV] 说话人「' + sp.name + '」克隆失败，立即中止本次合成：' + failReason, 'e');
      S.segments.forEach(function(sg) {
        if (sg.speaker === sp.name) { sg.status = 'error'; sg.error = failReason; }
      });
      renderSegmentTable();
      updateProgress();
      if (typeof showNvQuotaModal === 'function') showNvQuotaModal(S.nvLastCloneCode || 70001006, '说话人「' + sp.name + '」音色克隆失败：' + failReason);
      S._nvActiveCloneRefs = [];
      return;
    }
    speakerRefIds[sp.name] = refId;
    S._nvActiveCloneRefs.push(refId);

    // Save back the reference ID
    voiceData.nvReferenceId = refId;
    // Also update the saved source if any
    if (S.speakerAssignments[sp.name]) {
      var src = S.audioSources.find(function(s) { return s.id === S.speakerAssignments[sp.name]; });
      if (src) { src.nvReferenceId = refId; src.nvReferenceScope = getNvAccountScope(); saveAudioSources(); }
    }
  }
  S._nvActiveCloneRefs = [];

  // Generate segments using the appropriate reference ID
  var waitMs = (S.config.nvWait || 16) * 1000;
  var consecutive70002002 = 0;
  for (var i = 0; i < S.segments.length; i++) {
    if (S.cancelRequested) break;

    var seg = S.segments[i];
    var refId = speakerRefIds[seg.speaker];
    if (!refId) {
      seg.status = 'error';
      seg.error = '说话人 ' + seg.speaker + ' 克隆失败';
      renderSegmentTable();
      updateProgress();
      continue;
    }

    try {
      var rawForSegM = (S.previewEdits && S.previewEdits[i] !== undefined) ? S.previewEdits[i] : seg.text;
      var preparedText = (S.previewEdits && S.previewEdits[i] !== undefined) ? rawForSegM : await preprocessTextForTTSSmart(rawForSegM);
      var spKeyM = (seg.speaker || '默认') + ':' + (S.speakerAssignments[seg.speaker] || refId || '');
      var cachedPreviewM = getValidPreviewAudioCache(i, preparedText, spKeyM);
      if (cachedPreviewM) {
        seg.audioBlob = cachedPreviewM.audioBlob;
        seg.duration = cachedPreviewM.duration;
        seg.status = 'done';
        seg.reusedPreview = true;
        appLog('[NV] 段' + (i+1) + '/' + S.segments.length + ' (' + (seg.speaker || '默认') + ') 复用 Step 2 试听缓存 (' + seg.duration.toFixed(1) + 's)，跳过重复合成', 's');
        renderSegmentTable();
        updateProgress();
        continue;
      }

      seg.status = 'submitting';
      renderSegmentTable();

      var remainWaitM = S.nvLastTtsAt ? Math.max(0, waitMs - (Date.now() - S.nvLastTtsAt)) : 0;
      if (remainWaitM > 400) {
        seg.status = 'processing';
        renderSegmentTable();
        showToast('冷却等待 ' + Math.ceil(remainWaitM / 1000) + '秒后继续...', 'info');
        var waitStart = Date.now();
        while (Date.now() - waitStart < remainWaitM && !S.cancelRequested) {
          await sleep(400);
        }
        if (S.cancelRequested) break;
      }

      appLog('[NV] 生成段' + (i+1) + '/' + S.segments.length + ' (说话人: ' + (seg.speaker || '默认') + ')', 'i');
      var spVoiceData = S.speakerVoiceData[seg.speaker];
      var audioBlob = await nvGenerateSegment(preparedText, refId, i, spVoiceData, function(newRef) { refId = newRef; speakerRefIds[seg.speaker] = newRef; if (spVoiceData) spVoiceData.nvReferenceId = newRef; });
      if (!audioBlob) {
        seg.status = 'cancelled';
        renderSegmentTable();
        continue;
      }

      var decodedDur = 0;
      try {
        var audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        var audioBuffer = await audioCtx.decodeAudioData(await audioBlob.arrayBuffer());
        decodedDur = audioBuffer.duration;
        if (S.config.audioHealthCheck !== false) {
          var health = checkSegmentAudioHealth(audioBuffer, preparedText);
          if (!health.ok && !S.cancelRequested) {
            appLog('[NV] 段' + (i+1) + ' 质检告警: ' + health.reason + '，等待 ' + (waitMs/1000) + 's 后自动重试 1 次...', 'w');
            var retryWaitStart = Date.now();
            while (Date.now() - retryWaitStart < waitMs && !S.cancelRequested) { await sleep(500); }
            if (!S.cancelRequested) {
              var retryBlob = await nvGenerateSegment(preparedText, refId, i, spVoiceData, function(newRef) { refId = newRef; speakerRefIds[seg.speaker] = newRef; if (spVoiceData) spVoiceData.nvReferenceId = newRef; });
              if (retryBlob) {
                var retryBuf = await audioCtx.decodeAudioData(await retryBlob.arrayBuffer());
                var retryHealth = checkSegmentAudioHealth(retryBuf, preparedText);
                if (retryHealth.ok || Math.abs(retryHealth.cps - 4.8) < Math.abs(health.cps - 4.8)) {
                  audioBlob = retryBlob;
                  decodedDur = retryBuf.duration;
                  appLog('[NV] 段' + (i+1) + ' 重试更佳 (cps=' + retryHealth.cps.toFixed(1) + ')', 's');
                }
              }
            }
          }
        }
        audioCtx.close();
      } catch(de) {
        decodedDur = audioBlob.size / (24000 * 2);
      }
      seg.audioBlob = audioBlob;
      seg.duration = decodedDur;
      seg.status = 'done';
      consecutive70002002 = 0;
      appLog('[NV] 段' + (i+1) + ' OK (' + (seg.speaker || '默认') + ')', 's');
    } catch(e) {
      seg.status = 'error';
      seg.error = e.message;
      appLog('[NV] 段' + (i+1) + ' 失败 (' + (seg.speaker || '默认') + '): ' + e.message, 'e');
      if (e && e.abortAll) {
        appLog('[NV] 检测到限额/登录过期 (' + (e.nvErrorCode || '') + ')，立即熔断并停止后续分段', 'w');
        renderSegmentTable();
        updateProgress();
        if (typeof showNvQuotaModal === 'function') showNvQuotaModal(e.nvErrorCode, e.message);
        break;
      }
      if (e && e.nvErrorCode === 70002002) {
        consecutive70002002++;
        if (consecutive70002002 >= 3) {
          var cbMsgM = '连续 3 段触发上游合成失败（70002002），已自动熔断以免继续空等。建议在「设置 → 账号」查验登录态、清理云端音色或切换账号后重试。';
          appLog('[NV] ' + cbMsgM, 'w');
          renderSegmentTable();
          updateProgress();
          if (typeof showNvQuotaModal === 'function') showNvQuotaModal(70002002, cbMsgM);
          break;
        }
      } else {
        consecutive70002002 = 0;
      }
    }
    renderSegmentTable();
    updateProgress();
  }
}

function cancelGenerate() {
  S.cancelRequested = true;
  showToast('正在取消...', 'info');
}

function updateProgress() {
  var total = S.segments.length;
  var done = S.segments.filter(function(s) { return s.status === 'done' || s.status === 'error' || s.status === 'cancelled'; }).length;
  var pct = total > 0 ? Math.round(done / total * 100) : 0;
  E.progressFill.style.width = pct + '%';
}

function updateElapsed() {
  var elapsed = Math.floor((Date.now() - S.elapsedStart) / 1000);
  var min = Math.floor(elapsed / 60);
  var sec = elapsed % 60;
  E.elapsed.textContent = '已用时: ' + (min > 0 ? min + 'm ' : '') + sec + 's';
}

// v2.15: Per-segment preview with play/stop toggle
var _segPreviewAudio = null;
var _segPreviewBtn = null;
function previewSegment(idx, btnEl) {
  // If currently playing this segment, stop
  if (_segPreviewAudio && _segPreviewAudio._segIdx === idx) {
    _segPreviewAudio.pause();
    _segPreviewAudio = null;
    if (_segPreviewBtn) _segPreviewBtn.innerHTML = svgIcon('play');
    _segPreviewBtn = null;
    return;
  }
  // Stop any other playing segment
  if (_segPreviewAudio) {
    _segPreviewAudio.pause();
    _segPreviewAudio = null;
    if (_segPreviewBtn) _segPreviewBtn.innerHTML = svgIcon('play');
  }
  var seg = S.segments[idx];
  if (!seg || !seg.audioBlob) { showToast('该段尚无音频', 'error'); return; }
  _segPreviewBtn = btnEl;
  _segPreviewAudio = new Audio(URL.createObjectURL(seg.audioBlob));
  _segPreviewAudio._segIdx = idx;
  _segPreviewAudio.play().then(function() {
    if (btnEl) btnEl.innerHTML = svgIcon('pause');
  }).catch(function() { showToast('播放失败', 'error'); });
  _segPreviewAudio.onended = function() {
    URL.revokeObjectURL(_segPreviewAudio.src);
    _segPreviewAudio = null;
    if (_segPreviewBtn) _segPreviewBtn.innerHTML = svgIcon('play');
    _segPreviewBtn = null;
  };
  _segPreviewAudio.onerror = function() {
    _segPreviewAudio = null;
    if (_segPreviewBtn) _segPreviewBtn.innerHTML = svgIcon('play');
    _segPreviewBtn = null;
    showToast('播放失败', 'error');
  };
}

function renderSegmentTable() {
  var table = E.segTable;
  var tbody = E.segBody;
  if (S.segments.length === 0) { table.style.display = 'none'; return; }
  table.style.display = 'table';
  // Build speaker index map for color coding
  var spIndexMap = {};
  for (var sdi = 0; sdi < S.detectedSpeakers.length; sdi++) {
    spIndexMap[S.detectedSpeakers[sdi].name] = sdi;
  }
  // v2.16: Check if any segments have been edited after generation completed
  var hasEditsAfterDone = S.segments.some(function(s) { return s.edited && s.status === 'done'; });
  if (hasEditsAfterDone && !S.isGenerating) {
    var genBtn = document.getElementById('generateBtn');
    var genBtnText = document.getElementById('genBtnText');
    if (genBtn && genBtnText) {
      genBtnText.innerHTML = svgIcon('pen') + ' 应用更改（重新生成改动段）';
      genBtn.style.opacity = '1';
      genBtn.disabled = false;
      genBtn.onclick = applySegmentEdits;
    }
  } else if (!S.isGenerating) {
    var genBtn2 = document.getElementById('generateBtn');
    var genBtnText2 = document.getElementById('genBtnText');
    if (genBtn2 && genBtnText2 && !genBtn2.onclick.toString().match('onGenerateClick')) {
      genBtnText2.innerHTML = svgIcon('zap') + ' 开始合成 (NiceVoice)';
      genBtn2.onclick = onGenerateClick;
    }
  }
  var html = '';
  S.segments.forEach(function(seg, i) {
    var statusLabel = { 'pending': '等待', 'cloning': '克隆', 'submitting': '提交', 'processing': '生成', 'done': (seg.reusedPreview ? '复用试听' : '完成'), 'error': '失败', 'cancelled': '取消' }[seg.status] || seg.status;
    var durText = seg.duration > 0 ? seg.duration.toFixed(1) + 's' : '-';
    var shortText = seg.text.length > 40 ? seg.text.substring(0, 40) + '...' : seg.text;
    var speakerBadge = '';
    if (seg.speaker && S.speakerMode === 'multi') {
      var spIdx = spIndexMap[seg.speaker];
      if (spIdx === undefined) spIdx = 0;
      speakerBadge = '<span class="seg-speaker sp' + (spIdx % 5) + '">' + escHtml(seg.speaker) + '</span>';
    }
    var previewBtn = '';
    if (seg.status === 'done' && seg.audioBlob) {
      previewBtn = '<button onclick="previewSegment(' + i + ', this)" title="试听" style="background:transparent;border:none;color:var(--blue);cursor:pointer;font-size:14px;padding:2px 6px">' + svgIcon('play') + '</button>';
    }
    // v2.16: Make seg-text clickable to edit (disabled during generation)
    var canEdit = !S.isGenerating;
    var editIndicator = seg.edited ? ' <span style="color:var(--orange);font-size:10px">' + svgIcon('pen') + '</span>' : '';
    var segTextCell = '';
    if (canEdit) {
      segTextCell = '<td class="seg-text" title="点击编辑文本" style="cursor:text" onclick="editSegmentText(' + i + ', this)">' + speakerBadge + escHtml(shortText) + editIndicator + '</td>';
    } else {
      segTextCell = '<td class="seg-text" title="' + escHtml(seg.text) + '">' + speakerBadge + escHtml(shortText) + editIndicator + '</td>';
    }
    html += '<tr>';
    html += '<td>' + (i + 1) + '</td>';
    html += segTextCell;
    var statusErrTitle = (seg.status === 'error' && seg.error) ? ' title="' + escHtml(seg.error) + '"' : '';
    var statusErrHint = '';
    if (seg.status === 'error' && seg.error) {
      var shortErr = seg.error;
      if (shortErr.indexOf('70001012') >= 0) shortErr = '游客次数已用完，请点右上角登录';
      else if (shortErr.indexOf('70001006') >= 0) shortErr = '账号配额已用完，请切换账号';
      else if (shortErr.indexOf('20001000') >= 0) shortErr = '登录已过期，请重新登录';
      else if (shortErr.length > 36) shortErr = shortErr.substring(0, 34) + '…';
      statusErrHint = '<div class="seg-err-hint">' + escHtml(shortErr) + '</div>';
    }
    html += '<td' + statusErrTitle + '><div class="seg-status"><span class="sd ' + seg.status + '"></span>' + statusLabel + '</div>' + statusErrHint + '</td>';
    html += '<td>' + durText + '</td>';
    html += '<td>' + previewBtn + '</td>';
    html += '</tr>';
  });
  tbody.innerHTML = html;
}

// ==================== v2.16: Segment Text Editing ====================
var _segEditingIdx = -1;
var _segEditingOriginal = '';

function editSegmentText(idx, cellEl) {
  if (S.isGenerating) {
    showToast('生成中无法编辑', 'error');
    return;
  }
  // v2.20: Defensive check — cellEl may be orphaned
  if (!cellEl || !cellEl.parentNode || !document.body.contains(cellEl)) {
    renderSegmentTable();
    return;
  }
  var seg = S.segments[idx];
  if (!seg) return;
  // If currently editing another cell, commit it first (but do NOT re-render)
  if (_segEditingIdx >= 0 && _segEditingIdx !== idx) {
    commitSegmentEditSilent(); // v2.20: silent commit without re-render
  }
  _segEditingIdx = idx;
  _segEditingOriginal = seg.text;
  // Replace cell content with a textarea
  var speakerBadge = '';
  if (seg.speaker && S.speakerMode === 'multi') {
    var spIdx = S.detectedSpeakers.findIndex(function(s) { return s.name === seg.speaker; });
    if (spIdx < 0) spIdx = 0;
    speakerBadge = '<span class="seg-speaker sp' + (spIdx % 5) + '">' + escHtml(seg.speaker) + '</span>';
  }
  cellEl.innerHTML = speakerBadge + '<textarea data-seg-idx="' + idx + '" style="width:100%;min-height:60px;background:var(--surface2);border:1px solid var(--primary);color:var(--text);padding:4px 6px;border-radius:4px;font-size:12px;font-family:inherit;resize:vertical">' + escHtml(seg.text) + '</textarea>';
  cellEl.onclick = null;
  cellEl.style.cursor = 'default';
  var ta = cellEl.querySelector('textarea');
  if (!ta) return; // v2.20: guard
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
  // Auto-resize
  ta.style.height = ta.scrollHeight + 'px';
  ta.addEventListener('input', function() { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; });
  // v2.20: Commit on blur — use requestAnimationFrame to avoid race with click events
  ta.addEventListener('blur', function(e) {
    requestAnimationFrame(function() {
      if (_segEditingIdx === idx) { commitSegmentEdit(); }
    });
  });
  // Commit on Ctrl+Enter
  ta.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      ta.blur();
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      // Revert
      seg.text = _segEditingOriginal;
      _segEditingIdx = -1;
      _segEditingOriginal = '';
      renderSegmentTable();
    }
  });
}

// v2.20: Silent commit — saves text but does NOT re-render
function commitSegmentEditSilent() {
  if (_segEditingIdx < 0) return;
  var idx = _segEditingIdx;
  var seg = S.segments[idx];
  if (!seg) { _segEditingIdx = -1; return; }
  var ta = document.querySelector('textarea[data-seg-idx="' + idx + '"]');
  var newText = ta ? ta.value.trim() : _segEditingOriginal;
  _segEditingIdx = -1;
  var oldText = _segEditingOriginal;
  _segEditingOriginal = '';
  if (newText && newText !== oldText) {
    seg.text = newText;
    seg.edited = true;
    appLog('[EDIT-SILENT] 段 ' + (idx+1) + ' 已修改', 'i');
  }
}

function commitSegmentEdit() {
  if (_segEditingIdx < 0) return;
  var idx = _segEditingIdx;
  var seg = S.segments[idx];
  if (!seg) { _segEditingIdx = -1; return; }
  var ta = document.querySelector('textarea[data-seg-idx="' + idx + '"]');
  var newText = ta ? ta.value.trim() : _segEditingOriginal;
  _segEditingIdx = -1;
  var oldText = _segEditingOriginal;
  _segEditingOriginal = '';
  if (newText && newText !== oldText) {
    seg.text = newText;
    seg.edited = true;
    // Scenario logic:
    // a) seg.status === 'pending': just update text, will use new text when generated
    // b) generating (cloning/submitting/processing): shouldn't happen because we block editing, but guard anyway
    // c) seg.status === 'done' && S.isGenerating: mark for regen after current sequence
    // d) seg.status === 'done' && !S.isGenerating: mark for regen via "Apply Changes" button
    if (seg.status === 'done') {
      if (S.isGenerating) {
        // Scenario c: queue for regen after current sequence
        seg._pendingRegen = true;
        appLog('[EDIT] 段 ' + (idx+1) + ' 已修改，将在当前序列完成后重新生成', 'i');
        showToast('段 ' + (idx+1) + ' 修改已记录，将在当前序列完成后重新生成', 'info');
      } else {
        // Scenario d: change button to "Apply Changes"
        appLog('[EDIT] 段 ' + (idx+1) + ' 已修改，点击"应用更改"重新生成', 'i');
        showToast('段 ' + (idx+1) + ' 已修改，点击"应用更改"按钮重新生成', 'info');
      }
    } else if (seg.status === 'pending') {
      // Scenario a: will use new text when generated
      appLog('[EDIT] 段 ' + (idx+1) + ' 已修改，将使用新文本生成', 'i');
      showToast('段 ' + (idx+1) + ' 已修改', 'success');
    } else {
      // cloning/submitting/processing/error/cancelled - shouldn't normally happen
      appLog('[EDIT] 段 ' + (idx+1) + ' 状态为 ' + seg.status + '，修改已记录', 'w');
    }
  }
  renderSegmentTable();
}

async function applySegmentEdits() {
  // Scenario d: regenerate only edited segments, then re-concatenate
  var editedSegs = S.segments.filter(function(s) { return s.edited && s.status === 'done'; });
  if (editedSegs.length === 0) {
    showToast('没有需要重新生成的段落', 'info');
    return;
  }
  // Validate voice assignments
  var speakersToValidate = S.speakerMode === 'multi' ? S.detectedSpeakers : [{ name: '默认' }];
  for (var vi = 0; vi < speakersToValidate.length; vi++) {
    var spName = speakersToValidate[vi].name;
    if (!S.speakerVoiceData[spName]) {
      if (S.speakerAssignments[spName]) {
        var src = S.audioSources.find(function(s) { return s.id === S.speakerAssignments[spName]; });
        if (src) S.speakerVoiceData[spName] = buildVoiceDataFromSource(src);
      }
      if (!S.speakerVoiceData[spName]) {
        showToast('请为说话人 "' + spName + '" 分配音源', 'error');
        return;
      }
    }
  }

  S.isGenerating = true;
  S.cancelRequested = false;
  E.generateBtn.disabled = true;
  E.genBtnText.innerHTML = '<span class="spinner"></span> 重新生成改动段...';
  E.cancelBtn.style.display = 'block';
  E.progressBar.classList.add('active');

  appLog('[REGEN] 开始重新生成 ' + editedSegs.length + ' 个改动段', 'i');
  var regenIndices = [];
  S.segments.forEach(function(s, i) { if (s.edited && s.status === 'done') regenIndices.push(i); });

  var successCount = 0;
  var failCount = 0;
  for (var ri = 0; ri < regenIndices.length; ri++) {
    if (S.cancelRequested) break;
    var idx = regenIndices[ri];
    var seg = S.segments[idx];
    appLog('[REGEN] 重新生成段 ' + (idx+1) + '/' + S.segments.length, 'i');
    try {
      // Get reference voice for this segment's speaker
      var spName = seg.speaker || '默认';
      var voiceData = S.speakerVoiceData[spName];
      if (!voiceData) { throw new Error('No voice data for ' + spName); }
      var referenceId = await nvCloneVoice(voiceData);
      if (!referenceId) throw new Error('Clone failed for ' + spName);
      // Apply preprocessing (previewEdits or smart preprocess)
      var textToUse = await preprocessTextForTTSSmart((S.previewEdits && S.previewEdits[idx] !== undefined) ? S.previewEdits[idx] : seg.text);
      var audioBlob = await nvGenerateSegment(textToUse, referenceId, idx, voiceData, function(newRef) { referenceId = newRef; if (voiceData) voiceData.nvReferenceId = newRef; });
      if (audioBlob) {
        seg.audioBlob = audioBlob;
        seg.edited = false;
        seg._pendingRegen = false;
        seg.status = 'done';
        successCount++;
        appLog('[REGEN] 段 ' + (idx+1) + ' 重新生成成功', 'i');
      } else {
        failCount++;
        seg.status = 'error';
        seg.error = '重新生成失败';
      }
    } catch(e) {
      failCount++;
      seg.status = 'error';
      seg.error = e.message;
      appLog('[REGEN] 段 ' + (idx+1) + ' 失败: ' + e.message, 'e');
    }
    renderSegmentTable();
    // NV wait between segments
    if (S.engine === 'nicevoice' && ri < regenIndices.length - 1) {
      await sleep((S.config.nvWait || 16) * 1000);
    }
  }

  S.isGenerating = false;
  E.cancelBtn.style.display = 'none';
  E.generateBtn.disabled = false;

  if (successCount > 0) {
    // Re-concatenate
    try {
      await concatenateAudio();
      // Refresh result audio
      if (S.resultWavUrl) { URL.revokeObjectURL(S.resultWavUrl); }
      S.resultWavUrl = URL.createObjectURL(S.resultWavBlob);
      E.resultAudio.src = S.resultWavUrl;
      E.resultSection.classList.add('active');
      // Regenerate SRT
      generateSrt();
      showToast('应用更改完成：' + successCount + ' 段重新生成' + (failCount > 0 ? '，' + failCount + ' 段失败' : ''), 'success');
    } catch(e) {
      showToast('重新拼合失败: ' + e.message, 'error');
    }
  } else {
    showToast('所有段重新生成失败', 'error');
  }
  renderSegmentTable();
}


// ==================== v2.23: Web Audio Silence Trimming & Health Check ====================
// Mirrors Skill ffmpeg silence trimming: removes NiceVoice's ~0.2s lead + ~0.4s tail dead air,
// preserves 25ms natural breath pad + 10ms linear fade-in/out for zero-click smooth joins.
function trimBufferSilence(audioCtx, buffer, thresholdDb, padMs, fadeMs) {
  if (!buffer || buffer.length === 0) return buffer;
  thresholdDb = (thresholdDb === undefined) ? -38 : thresholdDb;
  padMs = (padMs === undefined) ? 25 : padMs;
  fadeMs = (fadeMs === undefined) ? 10 : fadeMs;
  var threshold = Math.pow(10, thresholdDb / 20);
  var sr = buffer.sampleRate;
  var numCh = buffer.numberOfChannels;
  var len = buffer.length;
  var winSamples = Math.max(1, Math.floor(sr * 0.01)); // 10ms RMS window

  // Compute max amplitude across channels per window
  var firstActive = -1;
  var lastActive = -1;
  for (var start = 0; start < len; start += winSamples) {
    var end = Math.min(len, start + winSamples);
    var sumSq = 0;
    var count = 0;
    for (var ch = 0; ch < numCh; ch++) {
      var data = buffer.getChannelData(ch);
      for (var i = start; i < end; i++) { sumSq += data[i] * data[i]; count++; }
    }
    var rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    if (rms >= threshold) {
      if (firstActive < 0) firstActive = start;
      lastActive = end;
    }
  }
  if (firstActive < 0 || lastActive <= firstActive) return buffer;

  var padSamples = Math.floor((padMs / 1000) * sr);
  var trimStart = Math.max(0, firstActive - padSamples);
  var trimEnd = Math.min(len, lastActive + padSamples);
  var newLen = trimEnd - trimStart;
  if (newLen <= 0 || newLen >= len - Math.floor(sr * 0.04)) return buffer;

  var out = audioCtx.createBuffer(numCh, newLen, sr);
  var fadeSamples = Math.min(Math.floor((fadeMs / 1000) * sr), Math.floor(newLen / 4));
  for (var c = 0; c < numCh; c++) {
    var src = buffer.getChannelData(c);
    var dst = out.getChannelData(c);
    for (var j = 0; j < newLen; j++) {
      var sample = src[trimStart + j];
      if (j < fadeSamples) sample *= (j / fadeSamples);
      else if (j >= newLen - fadeSamples) sample *= ((newLen - 1 - j) / fadeSamples);
      dst[j] = sample;
    }
  }
  return out;
}

// v2.23: Detect severe upstream NiceVoice glitches (word-skipping / looping / mid-sentence dead air)
function checkSegmentAudioHealth(buffer, spokenText) {
  if (!buffer || !spokenText) return { ok: true, cps: 0, maxInternalSilenceSec: 0, reason: '' };
  var cleanChars = spokenText.replace(/[\\s\\p{P}\\p{S}，。！？、；：“”‘’《》【】（）()\\[\\],.!?;:'"\\-…—]/gu, '').length;
  if (cleanChars < 10) return { ok: true, cps: 0, maxInternalSilenceSec: 0, reason: '' };

  var sr = buffer.sampleRate;
  var data = buffer.getChannelData(0);
  var len = data.length;
  var winSamples = Math.max(1, Math.floor(sr * 0.02)); // 20ms window
  var threshold = Math.pow(10, -38 / 20);

  var activeFlags = [];
  var firstIdx = -1, lastIdx = -1;
  for (var pos = 0; pos < len; pos += winSamples) {
    var end = Math.min(len, pos + winSamples);
    var sumSq = 0;
    for (var i = pos; i < end; i++) sumSq += data[i] * data[i];
    var active = Math.sqrt(sumSq / (end - pos)) >= threshold;
    activeFlags.push(active);
    if (active) {
      if (firstIdx < 0) firstIdx = activeFlags.length - 1;
      lastIdx = activeFlags.length - 1;
    }
  }
  if (firstIdx < 0 || lastIdx <= firstIdx) {
    return { ok: false, cps: 0, maxInternalSilenceSec: buffer.duration, reason: '音频几乎全静音' };
  }
  var speechDur = (lastIdx - firstIdx + 1) * 0.02;
  var cps = cleanChars / Math.max(speechDur, 0.2);

  // Measure longest internal silence between firstActive and lastActive
  var curSilent = 0, maxSilent = 0;
  for (var k = firstIdx; k <= lastIdx; k++) {
    if (!activeFlags[k]) { curSilent++; if (curSilent > maxSilent) maxSilent = curSilent; }
    else curSilent = 0;
  }
  var maxInternalSilenceSec = maxSilent * 0.02;

  if (cps > 9.5) return { ok: false, cps: cps, maxInternalSilenceSec: maxInternalSilenceSec, reason: '语速异常过快(' + cps.toFixed(1) + '字/秒，疑似吞字跳音)' };
  if (cps < 1.6) return { ok: false, cps: cps, maxInternalSilenceSec: maxInternalSilenceSec, reason: '语速异常过慢(' + cps.toFixed(1) + '字/秒，疑似重复卡顿)' };
  if (maxInternalSilenceSec > 1.5) return { ok: false, cps: cps, maxInternalSilenceSec: maxInternalSilenceSec, reason: '句中异常停顿(' + maxInternalSilenceSec.toFixed(2) + 's)' };
  return { ok: true, cps: cps, maxInternalSilenceSec: maxInternalSilenceSec, reason: '' };
}

// ==================== Audio Concatenation ====================

// ==================== v2.27.0 Unified Active-RMS Loudness Equalization ====================
function computeActiveRms(buffer) {
  var sumSq = 0, cnt = 0;
  for (var ch = 0; ch < buffer.numberOfChannels; ch++) {
    var d = buffer.getChannelData(ch);
    for (var i = 0; i < d.length; i++) {
      var v = d[i];
      if (Math.abs(v) > 0.01) { sumSq += v * v; cnt++; }
    }
  }
  return cnt > 0 ? Math.sqrt(sumSq / cnt) : computeRms(buffer);
}

function equalizeVoiceBuffer(audioCtx, buf) {
  if (S.config.trimSilenceEnabled !== false) {
    buf = trimBufferSilence(audioCtx, buf, -38, 25, 10);
  }
  var rms = computeActiveRms(buf);
  var targetRms = 0.126; // -18 dBFS uniform speech loudness across all speakers & voices
  var gain = rms > 0.002 ? Math.min(3.5, Math.max(0.25, targetRms / rms)) : 1.0;
  var peak = computePeak(buf);
  var maxCeiling = 0.841; // -1.5 dBFS soft ceiling (no clipping)
  if (peak * gain > maxCeiling && peak > 0) gain = maxCeiling / peak;
  return applyGainToBuffer(buf, gain);
}

async function concatenateAudio() {
  var successSegs = S.segments.filter(function(s) { return s.status === 'done' && s.audioBlob; });
  if (successSegs.length === 0) throw new Error('No audio segments');

  var audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  S.segmentBuffers = [];
  S.segmentDurations = [];

  var vGain = (S.config.voiceVolume !== undefined) ? S.config.voiceVolume : 1.0;
  for (var i = 0; i < successSegs.length; i++) {
    var arrayBuffer = await successSegs[i].audioBlob.arrayBuffer();
    var audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    audioBuffer = equalizeVoiceBuffer(audioCtx, audioBuffer);
    if (Math.abs(vGain - 1.0) > 0.01) audioBuffer = applyGainToBuffer(audioBuffer, vGain);
    successSegs[i].duration = audioBuffer.duration;
    S.segmentBuffers.push(audioBuffer);
    S.segmentDurations.push(audioBuffer.duration);
  }
  appLog('[POST] 已完成首尾静音裁剪与跨说话人 RMS 响度均衡（-18 dBFS）', 'i');

  var totalDuration = 0;
  var sampleRate = S.segmentBuffers[0].sampleRate;
  var numberOfChannels = S.segmentBuffers[0].numberOfChannels;
  for (var i = 0; i < S.segmentBuffers.length; i++) {
    totalDuration += S.segmentBuffers[i].duration;
    sampleRate = Math.max(sampleRate, S.segmentBuffers[i].sampleRate);
  }

  // v2.21: natural pause between segments (fixes "sentences glued together")
  var segGapMs = (S.config.segGapMs === undefined) ? 150 : parseInt(S.config.segGapMs, 10) || 0;
  var gapSamples = Math.round((segGapMs / 1000) * sampleRate);

  var totalSamples = Math.ceil(totalDuration * sampleRate) + gapSamples * Math.max(0, S.segmentBuffers.length - 1);
  var resultBuffer = audioCtx.createBuffer(numberOfChannels, totalSamples, sampleRate);

  var offset = 0;
  for (var i = 0; i < S.segmentBuffers.length; i++) {
    var buf = S.segmentBuffers[i];
    // Resample if needed (simple: copy directly assuming same sampleRate)
    for (var ch = 0; ch < numberOfChannels; ch++) {
      var sourceData = buf.getChannelData(Math.min(ch, buf.numberOfChannels - 1));
      resultBuffer.copyToChannel(sourceData, ch, offset);
    }
    offset += buf.length + gapSamples;
  }
  audioCtx.close();

  // v2.14: Splice intro/outro BEFORE BGM mixing
  var _hasIntroAsset = S.config.introEnabled && getSelectedMediaAsset('intro');
  var _hasOutroAsset = S.config.outroEnabled && getSelectedMediaAsset('outro');
  if (_hasIntroAsset || _hasOutroAsset) {
    try {
      resultBuffer = await spliceIntroOutro(resultBuffer);
      appLog('[POST] Intro/outro spliced', 'i');
    } catch(e) {
      appLog('[POST] Intro/outro splice failed: ' + e.message, 'e');
    }
  }

  // Save voice-only WAV
  S.resultWavBlobVoiceOnly = audioBufferToWav(resultBuffer);

  // v2.14: BGM mixing with sidechain ducking
  if (S.config.bgmEnabled && getSelectedMediaAsset('bgm')) {
    try {
      resultBuffer = await mixBgmIntoVoice(resultBuffer);
      appLog('[POST] BGM mixed in', 'i');
    } catch(e) {
      appLog('[POST] BGM mix failed: ' + e.message, 'e');
    }
  }

  S.resultWavBlob = audioBufferToWav(resultBuffer);
}

// ==================== WAV Encoding ====================
function audioBufferToWav(buffer) {
  var numChannels = buffer.numberOfChannels;
  var sampleRate = buffer.sampleRate;
  var bitDepth = 16;
  var bytesPerSample = bitDepth / 8;
  var blockAlign = numChannels * bytesPerSample;
  var dataLength = buffer.length * blockAlign;
  var totalLength = 44 + dataLength;
  var arrayBuffer = new ArrayBuffer(totalLength);
  var view = new DataView(arrayBuffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, totalLength - 8, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataLength, true);

  var channels = [];
  for (var ch = 0; ch < numChannels; ch++) channels.push(buffer.getChannelData(ch));
  var offset = 44;
  for (var i = 0; i < buffer.length; i++) {
    for (var ch = 0; ch < numChannels; ch++) {
      var sample = Math.max(-1, Math.min(1, channels[ch][i]));
      sample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
      view.setInt16(offset, sample | 0, true);
      offset += 2;
    }
  }
  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function writeString(view, offset, string) {
  for (var i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i));
}

// ==================== SRT Generation ====================
function generateSrt() {
  // v2.27.0: Strictly align SRT 1-line-per-cue to original input lines (never preprocessed/submitted text)
  var srt = '';
  var subtitleIndex = 1;
  var timeOffset = 0;
  var segGapSec = ((S.config.segGapMs === undefined ? 150 : parseInt(S.config.segGapMs, 10) || 0) / 1000);
  var bufIdx = 0;

  for (var si = 0; si < S.segments.length; si++) {
    var seg = S.segments[si];
    if (seg.status !== 'done') continue;
    var segDuration = S.segmentDurations[bufIdx] || seg.duration || 0;
    bufIdx++;

    var segLines = (seg.lines && seg.lines.length) ? seg.lines : (seg.origText || seg.text || '').split('\\n').filter(Boolean).map(function(t) { return { text: t }; });
    var validLines = [];
    for (var li = 0; li < segLines.length; li++) {
      var clean = cleanSubtitleText(segLines[li].text);
      if (clean) validLines.push(clean);
    }
    if (!validLines.length) {
      timeOffset += segDuration + segGapSec;
      continue;
    }

    var totalChars = 0;
    for (var vi = 0; vi < validLines.length; vi++) totalChars += validLines[vi].length;
    if (totalChars === 0) totalChars = 1;

    var rawDurs = validLines.map(function(t) { return (t.length / totalChars) * segDuration; });
    rebalanceSrtDurations(rawDurs, 0.5);

    var lineOffset = timeOffset;
    for (var wi = 0; wi < validLines.length; wi++) {
      var lineDur = rawDurs[wi];
      srt += subtitleIndex + '\\n';
      srt += formatSrtTime(lineOffset) + ' --> ' + formatSrtTime(lineOffset + lineDur) + '\\n';
      srt += validLines[wi] + '\\n\\n';
      subtitleIndex++;
      lineOffset += lineDur;
    }
    timeOffset += segDuration + segGapSec;
  }
  S.resultSrt = srt;
}

function rebalanceSrtDurations(durs, minSec) {
  minSec = minSec || 0.6;
  if (!durs || durs.length < 2) return durs;
  var total = 0;
  for (var i = 0; i < durs.length; i++) total += durs[i];
  if (total < minSec * durs.length) return durs; // cannot satisfy, leave as-is
  for (var pass = 0; pass < 3; pass++) {
    var deficit = 0, maxIdx = 0;
    for (var i = 0; i < durs.length; i++) {
      if (durs[i] < minSec) deficit += (minSec - durs[i]);
      if (durs[i] > durs[maxIdx]) maxIdx = i;
    }
    if (deficit <= 0.001) break;
    if (durs[maxIdx] - deficit < minSec) break;
    for (var i = 0; i < durs.length; i++) if (durs[i] < minSec) durs[i] = minSec;
    durs[maxIdx] -= deficit;
    break;
  }
  return durs;
}

// Auto-break text into subtitle lines
// maxLen: max chars per line (including punctuation), default 15
// minLen: min chars per line, default 5
function autoBreakSubtitle(text, maxLen, minLen) {
  if (!text || !text.trim()) return [];
  text = text.trim();
  if (!maxLen) maxLen = 15;
  if (!minLen) minLen = 5;
  if (text.length <= maxLen) return [text];

  // Step 1: Split at punctuation boundaries
  var chunks = [];
  var majorRe = /[，。！？；]/g;
  var last = 0, m;
  while ((m = majorRe.exec(text)) !== null) {
    var c = text.substring(last, m.index + 1);
    if (c) chunks.push(c);
    last = m.index + 1;
  }
  if (last < text.length) chunks.push(text.substring(last));

  // Sub-split chunks exceeding maxLen at minor punctuation
  var refined = [];
  for (var ci = 0; ci < chunks.length; ci++) {
    if (chunks[ci].length <= maxLen) { refined.push(chunks[ci]); continue; }
    var subRe = /[、：""''《》…—,\\s;:-]/g;
    var subLast = 0, sm;
    while ((sm = subRe.exec(chunks[ci])) !== null) {
      var sc = chunks[ci].substring(subLast, sm.index + 1);
      if (sc) refined.push(sc);
      subLast = sm.index + 1;
    }
    if (subLast < chunks[ci].length) refined.push(chunks[ci].substring(subLast));
    if (refined.length === 0) refined.push(chunks[ci]);
  }

  // Step 2: Merge chunks into lines up to maxLen
  var lines = [];
  var cur = '';
  for (var ri = 0; ri < refined.length; ri++) {
    if (cur.length + refined[ri].length <= maxLen) {
      cur += refined[ri];
    } else {
      if (cur) lines.push(cur);
      cur = refined[ri];
    }
  }
  if (cur) lines.push(cur);

  // Step 3: Force-split long lines + merge short lines + clean trailing punctuation
  var result = [];
  for (var li = 0; li < lines.length; li++) {
    var line = lines[li];
    while (line.length > maxLen) {
      var sp = maxLen;
      for (var off = 0; off <= 8 && sp - off > minLen; off++) {
        if (/[，。！？、；：""''《》…—,\\s;:-]/.test(line[sp - off])) { sp = sp - off + 1; break; }
      }
      result.push(line.substring(0, sp));
      line = line.substring(sp);
    }
    if (line) result.push(line);
  }

  // Merge short lines with neighbors
  var merged = [];
  for (var fi = 0; fi < result.length; fi++) {
    var cleaned = result[fi].replace(/[，,。.]+$/, '').trim();
    if (!cleaned) continue;
    if (cleaned.length < minLen && merged.length > 0) {
      var prevClean = merged[merged.length - 1].replace(/[，,。.]+$/, '').trim();
      if (prevClean.length + cleaned.length <= maxLen) {
        merged[merged.length - 1] += result[fi];
      } else {
        merged.push(result[fi]);
      }
    } else {
      merged.push(result[fi]);
    }
  }

  return merged;
}

// ==================== Line-to-Segment Mapping ====================
// Map original input lines to TTS segments using character count accumulation.
// This replaces the buggy getLinesInRange approach that caused:
//   - Duplicate lines (when a line spans two segments)
//   - Missing lines (when position tracking was off)
//   - Misaligned SRT timestamps
function mapOriginalLinesToSegments() {
  var inputText = E.textInput.value;
  var rawLines = inputText.split('\\n');
  var originalLines = [];
  for (var i = 0; i < rawLines.length; i++) {
    var trimmed = rawLines[i].trim();
    if (trimmed) originalLines.push(trimmed);
  }

  // Build the mapping: each segment gets its original lines
  var linePtr = 0; // current position in originalLines
  var result = [];  // array of { segIdx, bufIdx, lines: [{text, charStart, charEnd}] }

  var bufIdx = 0;
  for (var si = 0; si < S.segments.length; si++) {
    var seg = S.segments[si];
    if (seg.status !== 'done') continue;

    var segText = seg.textPlain || seg.text;
    var segTextLen = segText.length;
    var segLines = [];
    var accumulatedLen = 0;

    while (linePtr < originalLines.length) {
      var lineText = originalLines[linePtr];
      var newLen = accumulatedLen + lineText.length;

      // v2.21: no space joining anymore, so length accounting is exact.
      // Allow small tolerance (+3) for minor discrepancies from punctuation differences
      if (newLen <= segTextLen + 3) {
        var charStart = accumulatedLen; // position within the segment text
        segLines.push({ text: lineText, charStart: charStart, charEnd: charStart + lineText.length });
        accumulatedLen = newLen;
        linePtr++;
      } else if (accumulatedLen === 0 && segTextLen > 10 && lineText.length > 10) {
        // v2.21: this single line is longer than the WHOLE segment -> the line
        // was split across segments by the packer. Assign the spoken part to
        // THIS segment and keep the remainder for the next one, so subtitles
        // never show a whole line while only half of it is voiced (fixes
        // "从'的'开始半句在屏幕上"). Prefer splitting at punctuation.
        var limit = segTextLen + 3;
        var splitAt = -1;
        for (var p = limit; p > 5; p--) {
          if (/[，,。！？；、]/.test(lineText.charAt(p - 1))) { splitAt = p; break; }
        }
        if (splitAt < 0) splitAt = limit;
        var part1 = lineText.substring(0, splitAt);
        var rest = lineText.substring(splitAt);
        segLines.push({ text: part1, charStart: 0, charEnd: part1.length });
        originalLines[linePtr] = rest;
        break;
      } else {
        break;
      }
    }

    if (segLines.length === 0) {
      // Fallback: no lines mapped (shouldn't happen normally), use autoBreakSubtitle
      var autoLines = autoBreakSubtitle(segText, 15, 5);
      for (var ai = 0; ai < autoLines.length; ai++) {
        var aCharStart = ai === 0 ? 0 : segLines.length > 0 ? segLines[segLines.length - 1].charEnd : 0;
        segLines.push({ text: autoLines[ai], charStart: aCharStart, charEnd: aCharStart + autoLines[ai].length });
      }
    }

    result.push({ segIdx: si, bufIdx: bufIdx, lines: segLines });
    bufIdx++;
  }

  // Handle remaining original lines that weren't mapped to any segment
  // (e.g., if the last segments failed)
  while (linePtr < originalLines.length) {
    // Assign remaining lines to the last segment if possible, or create estimated entries
    if (result.length > 0) {
      var lastEntry = result[result.length - 1];
      lastEntry.lines.push({ text: originalLines[linePtr], charStart: -1, charEnd: -1 });
    }
    linePtr++;
  }

  return result;
}

function cleanSubtitleText(text) {
  if (!text) return '';
  text = text.trim();
  if (!text) return '';
  // Remove trailing commas and periods, but keep ！？""''《》…—
  text = text.replace(/[，,。.]+$/, '');
  return text;
}

function formatSrtTime(seconds) {
  var h = Math.floor(seconds / 3600);
  var m = Math.floor((seconds % 3600) / 60);
  var s = Math.floor(seconds % 60);
  var ms = Math.round((seconds % 1) * 1000);
  return pad2(h) + ':' + pad2(m) + ':' + pad2(s) + ',' + pad3(ms);
}

function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function pad3(n) { return n < 10 ? '00' + n : (n < 100 ? '0' + n : '' + n); }

// ==================== JianYing Project ZIP ====================
async function downloadJianYing() {
  await loadJSZip();
  if (!S.resultWavBlob) { showToast('请先生成音频', 'error'); return; }
  showToast('正在生成剪映工程...', 'info');
  try {
    var zip = new JSZip();
    var successSegs = S.segments.filter(function(s) { return s.status === 'done'; });
    if (successSegs.length === 0) { showToast('无可用音频段', 'error'); return; }

    // Project folder inside ZIP
    var projectName = S.projectName || 'TTS_Voice_Lab';
    var projectFolder = zip.folder(projectName);

    var audioMaterials = [], audioSegments = [], textMaterials = [], textSegments = [], speedMaterials = [];

    // ===== Calculate total duration =====
    var totalDurationUs = 0;
    var bufIdx = 0;
    var segTimeOffsets = []; // track start time of each segment in microseconds
    var segDurationsUs = []; // track duration of each segment in microseconds
    for (var si = 0; si < S.segments.length; si++) {
      if (S.segments[si].status !== 'done') continue;
      var segDurationSec = S.segmentDurations[bufIdx] || S.segments[si].duration;
      var segDurationUs = Math.round(segDurationSec * 1000000);
      segTimeOffsets.push(totalDurationUs);
      segDurationsUs.push(segDurationUs);
      totalDurationUs += segDurationUs;
      bufIdx++;
    }

    // ===== Single complete audio file =====
    var audioFileName = 'audio_main.wav';
    var audioArrayBuffer = await S.resultWavBlob.arrayBuffer();
    projectFolder.file(audioFileName, audioArrayBuffer);

    // Also include SRT in the project folder
    if (S.resultSrt) {
      projectFolder.file('audio_main.srt', S.resultSrt);
    }

    var audioMatId = hexId(), audioSegId = hexId(), audioSpeedId = hexId();
    audioMaterials.push({
      id: audioMatId, local_material_id: audioMatId, music_id: audioMatId,
      name: audioFileName, path: './' + audioFileName,
      duration: totalDurationUs, type: 'extract_music', category_name: 'local',
      check_flag: 3, local_id: '', source_platform: 0, source: 0, text_id: '', text_source: 0
    });
    speedMaterials.push({ id: audioSpeedId, speed: 1.0, mode: 0, type: 'speed' });
    audioSegments.push({
      id: audioSegId, material_id: audioMatId,
      target_timerange: { start: 0, duration: totalDurationUs },
      source_timerange: { start: 0, duration: totalDurationUs },
      speed: 1.0, volume: 1.0, extra_material_refs: [audioSpeedId],
      is_tone_modify: false, clip: null, render_index: 0, role: 0,
      group_id: '', track_attribute: 0, uniform_scale: null, source: 0
    });

    // ===== Subtitle segments =====
    var subtitleIndex = 0;
    // For multi-speaker mode, use segment's built-in lines to avoid marker mismatch
    var jySubtitleEntries = [];
    if (S.speakerMode === 'multi') {
      var jyBufIdx = 0;
      for (var si2 = 0; si2 < S.segments.length; si2++) {
        var seg2 = S.segments[si2];
        if (seg2.status !== 'done') continue;
        var jyLines = seg2.lines || [];
        if (jyLines.length === 0) {
          jyLines = autoBreakSubtitle(seg2.text, 15, 5).map(function(t) { return { text: t }; });
        }
        jySubtitleEntries.push({ bufIdx: jyBufIdx, lines: jyLines, speaker: seg2.speaker });
        jyBufIdx++;
      }
    } else {
      var segMap = mapOriginalLinesToSegments();
      for (var mi2 = 0; mi2 < segMap.length; mi2++) {
        jySubtitleEntries.push({ bufIdx: segMap[mi2].bufIdx, lines: segMap[mi2].lines, speaker: null });
      }
    }

    for (var ji = 0; ji < jySubtitleEntries.length; ji++) {
      var jyEntry = jySubtitleEntries[ji];
      var segDurationUs2 = segDurationsUs[jyEntry.bufIdx];
      var timeOffsetUs = segTimeOffsets[jyEntry.bufIdx];

      // Calculate total chars for proportional timing
      var totalChars = 0;
      for (var li = 0; li < jyEntry.lines.length; li++) totalChars += (jyEntry.lines[li].text || '').length;
      if (totalChars === 0) totalChars = 1;

      var lineOffsetUs = timeOffsetUs;
      for (var li = 0; li < jyEntry.lines.length; li++) {
        var lineText = jyEntry.lines[li].text || '';
        var lineDurationUs = Math.round((lineText.length / totalChars) * segDurationUs2);
        var cleanText = cleanSubtitleText(lineText);
        // Add speaker label in multi-speaker mode
        if (S.speakerMode === 'multi' && jyEntry.speaker) {
          cleanText = jyEntry.speaker + '：' + cleanText;
        }
        if (cleanText) {
          var textMatId = hexId(), textSegId = hexId(), textSpeedId = hexId();
          var textContent = JSON.stringify({
            styles: [{
              fill: { alpha: 1.0, content: { render_type: 'solid', solid: { alpha: 1.0, color: [1.0, 1.0, 1.0] } } },
              range: [0, cleanText.length], size: 10.0,
              strokes: [{ content: { solid: { alpha: 1.0, color: [0.0, 0.0, 0.0] } }, width: 0.08 }],
              bold: false, italic: false, underline: false
            }],
            text: cleanText
          });
          textMaterials.push({
            id: textMatId, content: textContent, type: 'subtitle',
            typesetting: 0, alignment: 1,
            letter_spacing: 0.0, line_spacing: 0.02,
            line_feed: 1, line_max_width: 0.82, force_apply_line_max_width: false,
            check_flag: 15, global_alpha: 1.0,
            font_id: 'NotoSansSC', font_name: '思源黑体', font_size: 10.0,
            local_id: '', source: 0, text_id: '', text_source: 0,
            path: '', category_id: '', category_name: 'local'
          });
          speedMaterials.push({ id: textSpeedId, speed: 1.0, mode: 0, type: 'speed' });
          textSegments.push({
            id: textSegId, material_id: textMatId,
            target_timerange: { start: lineOffsetUs, duration: lineDurationUs },
            source_timerange: null, speed: 1.0, volume: 1.0,
            clip: { alpha: 1.0, flip: { horizontal: false, vertical: false }, rotation: 0.0, scale: { x: 1.0, y: 1.0 }, transform: { x: 0.0, y: -0.8 } },
            uniform_scale: { on: true, value: 1.0 }, extra_material_refs: [textSpeedId],
            common_keyframes: [], keyframe_refs: [],
            enable_adjust: true, enable_color_correct_adjust: false,
            enable_color_curves: true, enable_color_match_adjust: false,
            enable_color_wheels: true, enable_lut: true, enable_smart_color_adjust: false,
            is_tone_modify: false, last_nonzero_volume: 1.0,
            reverse: false, track_attribute: 0, track_render_index: 0, visible: true
          });
          subtitleIndex++;
        }
        lineOffsetUs += lineDurationUs;
      }
    }

    var draftId = hexId().toUpperCase();
    var draftIdDashed = draftId.substring(0, 8) + '-' + draftId.substring(8, 12) + '-' + draftId.substring(12, 16) + '-' + draftId.substring(16, 20) + '-' + draftId.substring(20, 32);

    var draftContent = {
      id: draftIdDashed,
      canvas_config: { width: 1080, height: 1920, ratio: '9:16' },
      duration: totalDurationUs,
      materials: {
        videos: [], audios: audioMaterials, texts: textMaterials, images: [],
        speeds: speedMaterials, transitions: [], digital_humans: [], material_animations: [],
        effects: [], filters: [], stickers: [], masks: [], ai_transcriptions: [], auto_captions: [],
        sound_channel_mappings: [], bezier_curves: [], clouds: [], flowers: [], frames: [],
        hands: [], head_animations: [], log_color_wheels: [], magic_colors: [], material_colors: [],
        multi_language_refs: [], placeholders: [], primary_color_wheels: [], realtime_denoises: [],
        shape_templates: [], smart_crops: [], sound_effect_metadatas: [], text_templates: [],
        track_groups: [], video_effects: [], video_track_animations: [], vocal_beautifys: [],
        vocal_falsettos: [], video_generators: [],
        crop: { lower_left_x: 0, lower_left_y: 1, upper_right_x: 1, upper_right_y: 0 },
        personality_speaker_infos: [], ocr_text_labels: [], smart_relights: [], materials_changers: [],
        group_res: [], chaos_contents: [], virtual_projections: [], audio_fades: [], audio_effects: [],
        color_curves: [], material_labels: []
      },
      tracks: [
        { id: hexId(), type: 'audio', attribute: 0, flag: 0, is_default: false, segments: audioSegments, track_duration: totalDurationUs },
        { id: hexId(), type: 'text', attribute: 0, flag: 0, is_default: false, segments: textSegments, track_duration: totalDurationUs }
      ],
      metadata: { app_id: 1, app_version: '5.0.0', create_time: Date.now(), draft_id: draftIdDashed, draft_name: projectName, platform: 'windows', source: 0, timeline_materials_size_: 0, timeline_size_: 0, version: 1 },
      last_modified_platform: 'windows', name: projectName, new_version: '',
      platform: { os: 'windows', device: '' }, relationships: [], retouch_cover: '', source: 'default',
      update_time: Date.now(), version: 1
    };

    projectFolder.file('draft_content.json', JSON.stringify(draftContent, null, 2));
    var metaInfo = {
      draft_id: draftIdDashed, draft_name: projectName, draft_deeplink: '', draft_cover: '',
      draft_materials_covers: [], timeline_materials_size_: 0, create_time: Date.now(), update_time: Date.now(),
      is_from_ugc_template: false, is_draft_removed: false, is_invisible: false, source: 'default',
      tm_draft_cloud_id: '', tm_draft_cloud_resource_id: '', draft_cloud_purchase_info: '',
      is_commercialize_music_licensed: false
    };
    projectFolder.file('draft_meta_info.json', JSON.stringify(metaInfo, null, 2));

    var zipBlob = await zip.generateAsync({ type: 'blob' });
    var filename = getDownloadFilename('zip');
    downloadBlob(zipBlob, filename);
    showToast('剪映工程已下载', 'success');
  } catch(e) {
    showToast('生成剪映工程失败: ' + e.message, 'error');
  }
}

// ==================== Downloads ====================
function downloadWav() {
  if (!S.resultWavBlob) { showToast('请先生成音频', 'error'); return; }
  // Direct download from existing blob - no re-synthesis
  downloadBlob(S.resultWavBlob, getDownloadFilename('wav'));
}

function downloadSrt() {
  if (!S.resultSrt) { showToast('请先生成音频', 'error'); return; }
  downloadBlob(new Blob([S.resultSrt], { type: 'text/plain;charset=utf-8' }), getDownloadFilename('srt'));
}

function getDownloadFilename(ext) {
  var name = S.projectName || S.downloadTimestamp || (function() {
    var now = new Date();
    return '' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + pad2(now.getHours()) + pad2(now.getMinutes()) + pad2(now.getSeconds());
  })();
  return name + '.' + ext;
}

function downloadBlob(blob, filename) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
}

// ==================== Import/Export ====================
// ==================== Per-Page Config Export / Import / Reset ====================
function exportGeneralSettings() {
  saveConfig();
  var data = {
    version: APP_VERSION,
    page: 'general',
    general: {
      nvWait: S.config.nvWait,
      nvMaxChars: S.config.nvMaxChars,
      nvMaxPoll: S.config.nvMaxPoll,
      spBracket: S.config.spBracket,
      spColon: S.config.spColon,
      spCustomPatterns: S.config.spCustomPatterns || [],
      spBalanceThreshold: S.config.spBalanceThreshold
    }
  };
  var fname = 'settings_tts_' + formatFileTimestamp() + '.json';
  downloadJsonFile(data, fname);
  appLog('[操作] 导出通用配置：' + fname, 'i');
  showToast('已导出：' + fname, 'success');
}

function importGeneralSettings(event) {
  var file = event.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(e) {
    try {
      var data = JSON.parse(e.target.result);
      var g = data.general || data.config || data;
      Object.keys(DEFAULT_GENERAL_CONFIG).forEach(function(k) {
        if (g[k] !== undefined) S.config[k] = g[k];
      });
      saveConfig();
      applyConfigToUI();
      appLog('[操作] 导入通用配置：' + file.name, 'i');
      showToast('已导入通用配置', 'success');
    } catch(err) { showToast('导入失败: ' + err.message, 'error'); }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function resetGeneralSettings() {
  if (!confirm('确认将「通用」页配置恢复为默认值？')) return;
  Object.keys(DEFAULT_GENERAL_CONFIG).forEach(function(k) {
    S.config[k] = JSON.parse(JSON.stringify(DEFAULT_GENERAL_CONFIG[k]));
  });
  saveConfig();
  applyConfigToUI();
  appLog('[操作] 重置通用配置为默认值', 'i');
  showToast('已重置「通用」页配置', 'success');
}

function exportRulesPageConfig() {
  saveConfig();
  ensurePronunciationRules();
  var data = {
    version: APP_VERSION,
    page: 'announcing',
    pronunciationRules: S.config.pronunciationRules,
    llmConfig: S.config.llmConfig || getDefaultLlmConfig()
  };
  var fname = 'announcing_tts_' + formatFileTimestamp() + '.json';
  downloadJsonFile(data, fname);
  appLog('[操作] 导出读音替换规则配置：' + fname, 'i');
  showToast('已导出：' + fname, 'success');
}

function importRulesPageConfig(event) {
  var file = event.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(e) {
    try {
      var data = JSON.parse(e.target.result);
      if (Array.isArray(data.pronunciationRules)) S.config.pronunciationRules = data.pronunciationRules;
      else if (Array.isArray(data)) S.config.pronunciationRules = data;
      if (data.llmConfig && typeof data.llmConfig === 'object') {
        S.config.llmConfig = Object.assign(getDefaultLlmConfig(), data.llmConfig);
      }
      saveConfig();
      applyConfigToUI();
      appLog('[操作] 导入读音替换规则配置：' + file.name, 'i');
      showToast('已导入读音替换规则配置', 'success');
    } catch(err) { showToast('导入失败: ' + err.message, 'error'); }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function resetRulesPageConfig() {
  if (!confirm('确认将「读音替换规则」及大模型配置恢复为默认值？')) return;
  S.config.pronunciationRules = JSON.parse(JSON.stringify(DEFAULT_PRONUNCIATION_RULES));
  S.config.llmConfig = getDefaultLlmConfig();
  saveConfig();
  applyConfigToUI();
  appLog('[操作] 重置读音替换规则与大模型配置为默认值', 'i');
  showToast('已重置「读音替换规则」配置', 'success');
}

// ==================== Unified Right Side Panel ====================
var _currentSidePanelTab = null;
var _currentSettingsSubTab = 'general';

function openSidePanel(tab) {
  tab = tab || 'settings';
  var panel = E.settingsPanel;
  var overlay = E.settingsOverlay;
  if (panel.classList.contains('open') && _currentSidePanelTab === tab) {
    closeSidePanel();
    return;
  }
  _currentSidePanelTab = tab;
  if (tab === 'settings') applyConfigToUI();
  switchSettingsTab(tab);
  panel.classList.add('open');
  overlay.classList.add('open');
  var navMap = { console: 'btnNavConsole', history: 'btnNavHistory', settings: 'btnNavSettings', about: 'btnNavAbout' };
  Object.keys(navMap).forEach(function(k) {
    var b = document.getElementById(navMap[k]);
    if (b) b.classList.toggle('active', k === tab);
  });
}

function closeSidePanel() {
  var panel = E.settingsPanel;
  var overlay = E.settingsOverlay;
  if (panel && panel.classList.contains('open')) {
    panel.classList.remove('open');
    overlay.classList.remove('open');
    saveConfig();
    checkApiStatus();
  }
  _currentSidePanelTab = null;
  ['btnNavConsole', 'btnNavHistory', 'btnNavSettings', 'btnNavAbout'].forEach(function(id) {
    var b = document.getElementById(id);
    if (b) b.classList.remove('active');
  });
}

function switchSettingsTab(tab) {
  var ids = { console: 'stabConsole', settings: 'stabSettings', history: 'stabHistory', about: 'stabAbout' };
  var titles = {
    console: svgIcon('term') + ' 控制台',
    settings: svgIcon('gear') + ' 设置',
    history: svgIcon('history') + ' 历史记录',
    about: svgIcon('info') + ' 关于 TTS语音实验室'
  };
  for (var key in ids) {
    var el = document.getElementById(ids[key]);
    if (el) el.style.display = (key === tab) ? '' : 'none';
  }
  var titleEl = document.getElementById('sidePanelTitle');
  if (titleEl && titles[tab]) titleEl.innerHTML = titles[tab];
  if (tab === 'console') {
    var lb = document.getElementById('logBox');
    if (lb) lb.scrollTop = lb.scrollHeight;
  }
  if (tab === 'history') renderHistoryList();
  if (tab === 'about') E.readmeBody.innerHTML = getReadmeContent();
}

function switchSettingsSubTab(sub) {
  _currentSettingsSubTab = (sub === 'rules' || sub === 'accounts') ? sub : 'general';
  var g = document.getElementById('settingsSubGeneral');
  var a = document.getElementById('settingsSubAccounts');
  var r = document.getElementById('settingsSubRules');
  var bg = document.getElementById('subTabGeneralBtn');
  var ba = document.getElementById('subTabAccountsBtn');
  var br = document.getElementById('subTabRulesBtn');
  if (g) g.style.display = _currentSettingsSubTab === 'general' ? '' : 'none';
  if (a) a.style.display = _currentSettingsSubTab === 'accounts' ? '' : 'none';
  if (r) r.style.display = _currentSettingsSubTab === 'rules' ? '' : 'none';
  if (bg) bg.classList.toggle('active', _currentSettingsSubTab === 'general');
  if (ba) ba.classList.toggle('active', _currentSettingsSubTab === 'accounts');
  if (br) br.classList.toggle('active', _currentSettingsSubTab === 'rules');
  if (_currentSettingsSubTab === 'rules') renderTtsRules();
  if (_currentSettingsSubTab === 'accounts') renderNvAccountsUI();
}

// ==================== History ====================
var historyDB = null;

function openHistoryDB() {
  return new Promise(function(resolve, reject) {
    if (historyDB) { resolve(historyDB); return; }
    var req = indexedDB.open('ttsvoicelab_history', 2);
    req.onupgradeneeded = function(e) {
      var db = e.target.result;
      if (!db.objectStoreNames.contains('records')) {
        db.createObjectStore('records', { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = function(e) { historyDB = e.target.result; resolve(historyDB); };
    req.onerror = function(e) { reject(e.target.error); };
  });
}


async function addHistory(entry) {
  try {
    var db = await openHistoryDB();
    var tx = db.transaction('records', 'readwrite');
    var store = tx.objectStore('records');
    // Store audio blob reference and SRT text
    entry.wavBlob = S.resultWavBlob;
    entry.srtText = S.resultSrt;
    entry.projectName = S.projectName || S.downloadTimestamp || 'audio';
    // v2.16: Store per-segment audio blobs and texts for history edit/restore
    entry.segmentAudios = S.segments.filter(function(s) { return s.status === 'done' && s.audioBlob; }).map(function(s) { return s.audioBlob; });
    entry.segmentTexts = S.segments.map(function(s) { return { text: s.text, speaker: s.speaker, status: s.status, duration: s.duration }; });
    entry.segmentMode = S.speakerMode;
    entry.detectedSpeakers = S.detectedSpeakers.map(function(s) { return { name: s.name, lineCount: s.lineCount, charCount: s.charCount }; });
    entry.speakerAssignments = JSON.parse(JSON.stringify(S.speakerAssignments || {}));
    store.add(entry);

    // Trim to maxHistory
    var countReq = store.count();
    countReq.onsuccess = function() {
      var count = countReq.result;
      if (count > (S.config.maxHistory || 10)) {
        // Get all keys, delete oldest
        var allReq = store.getAllKeys();
        allReq.onsuccess = function() {
          var keys = allReq.result;
          var toDelete = count - (S.config.maxHistory || 10);
          for (var i = 0; i < toDelete; i++) {
            store.delete(keys[i]);
          }
        };
      }
    };
  } catch(e) {
  }
}

async function clearHistory() {
  try {
    var db = await openHistoryDB();
    var tx = db.transaction('records', 'readwrite');
    tx.objectStore('records').clear();
    renderHistoryList();
    showToast('历史记录已清空', 'success');
  } catch(e) {
    showToast('清空历史失败', 'error');
  }
}

async function renderHistoryList() {
  try {
    var db = await openHistoryDB();
    var tx = db.transaction('records', 'readonly');
    var store = tx.objectStore('records');
    var req = store.getAll();
    req.onsuccess = function() {
      var history = req.result.reverse(); // newest first
      var el = E.historyList;
      if (!history.length) { el.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text2)">暂无历史记录</div>'; return; }
      var html = '<div style="text-align:right;margin-bottom:8px"><button class="clear-btn" onclick="clearHistory()">清空历史</button></div>';
      history.forEach(function(item) {
        var engLabel = 'NV';
        var hasAudio = !!item.wavBlob;
        // v2.16: Check if segment audios are available for edit/restore
        var hasSegmentAudios = !!(item.segmentAudios && item.segmentAudios.length > 0);
        html += '<div class="history-item">';
        html += '<div class="hi-top"><span class="hi-text">[' + engLabel + '] ' + escHtml(item.projectName || '未命名') + ' — ' + (item.success || 0) + '/' + (item.segments || 0) + ' 段</span><span class="hi-date">' + escHtml(item.date || '') + '</span></div>';
        html += '<div class="hi-detail">' + escHtml(item.text || '') + '</div>';
        if (hasAudio) {
          html += '<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">';
          html += '<button class="clear-btn" onclick="downloadHistoryItem(' + item.id + ',\\'wav\\')" style="color:var(--green);border-color:var(--green)">下载 WAV</button>';
          if (item.srtText) html += '<button class="clear-btn" onclick="downloadHistoryItem(' + item.id + ',\\'srt\\')" style="color:var(--blue);border-color:var(--blue)">下载 SRT</button>';
          // v2.16: Edit button - greyed out if no segment audios
          if (hasSegmentAudios) {
            html += '<button class="clear-btn" onclick="editHistoryItem(' + item.id + ')" style="color:var(--orange);border-color:var(--orange)">' + svgIcon('pen') + ' 编辑</button>';
          } else {
            html += '<button class="clear-btn" disabled style="opacity:0.4;cursor:not-allowed" title="分段音频已丢失，无法编辑">' + svgIcon('pen') + ' 编辑</button>';
          }
          html += '</div>';
        }
        html += '</div>';
      });
      el.innerHTML = html;
    };
  } catch(e) {
  }
}

async function downloadHistoryItem(id, type) {
  try {
    var db = await openHistoryDB();
    var tx = db.transaction('records', 'readonly');
    var store = tx.objectStore('records');
    var req = store.get(id);
    req.onsuccess = function() {
      var item = req.result;
      if (!item) { showToast('记录不存在', 'error'); return; }
      if (type === 'wav' && item.wavBlob) {
        downloadBlob(item.wavBlob, (item.projectName || 'audio') + '.wav');
      } else if (type === 'srt' && item.srtText) {
        downloadBlob(new Blob([item.srtText], { type: 'text/plain;charset=utf-8' }), (item.projectName || 'audio') + '.srt');
      } else {
        showToast('该类型文件不存在', 'error');
      }
    };
  } catch(e) {
    showToast('下载失败', 'error');
  }
}

// v2.16: Edit history item - restore segments to main UI
async function editHistoryItem(id) {
  try {
    var db = await openHistoryDB();
    var tx = db.transaction('records', 'readonly');
    var store = tx.objectStore('records');
    var req = store.get(id);
    req.onsuccess = function() {
      var item = req.result;
      if (!item) { showToast('记录不存在', 'error'); return; }
      if (!item.segmentAudios || item.segmentAudios.length === 0) {
        showToast('分段音频已丢失，无法编辑', 'error');
        return;
      }
      // Close history modal
      closeHistory();
      // Restore segments to S.segments
      S.segments = item.segmentTexts.map(function(t, i) {
        return {
          text: t.text,
          speaker: t.speaker,
          status: t.status === 'done' ? 'done' : 'pending',
          jobId: null,
          audioBlob: item.segmentAudios[i] || null,
          duration: t.duration || 0,
          error: null,
          edited: false
        };
      });
      // Restore speaker mode and detected speakers
      S.speakerMode = item.segmentMode || 'single';
      S.detectedSpeakers = item.detectedSpeakers || [];
      S.speakerAssignments = item.speakerAssignments || {};
      // Restore speaker voice data from current audio sources
      S.speakerVoiceData = {};
      Object.keys(S.speakerAssignments).forEach(function(spName) {
        var src = S.audioSources.find(function(s) { return s.id === S.speakerAssignments[spName]; });
        if (src) S.speakerVoiceData[spName] = buildVoiceDataFromSource(src);
      });
      // Restore result blobs
      S.resultWavBlob = item.wavBlob;
      S.resultSrt = item.srtText || '';
      if (S.resultWavUrl) { URL.revokeObjectURL(S.resultWavUrl); }
      S.resultWavUrl = S.resultWavBlob ? URL.createObjectURL(S.resultWavBlob) : null;
      // Restore text in textarea
      if (item.segmentTexts && item.segmentTexts.length > 0) {
        var fullText = item.segmentTexts.map(function(t) {
          return (t.speaker ? t.speaker + '：' : '') + t.text;
        }).join('\\n\\n');
        E.textInput.value = fullText;
        updateTextStats();
      }
      // Update UI
      renderSegmentTable();
      renderSpeakerAssignmentList();
      if (S.resultWavUrl) {
        E.resultAudio.src = S.resultWavUrl;
        E.resultSection.classList.add('active');
      }
      if (E.metadataCard) E.metadataCard.style.display = 'block';
      showToast('已从历史记录恢复 ' + S.segments.length + ' 段，可点击任意段文本编辑', 'success');
      appLog('[HISTORY-EDIT] Restored ' + S.segments.length + ' segments from history #' + id, 'i');
    };
  } catch(e) {
    showToast('恢复历史记录失败: ' + e.message, 'error');
  }
}

// ==================== README ====================

function getReadmeContent() {
  // v2.14: README stored as a top-of-file constant for single source of truth.
  // Render the markdown content as preformatted text for simplicity.
  return '<div style="white-space:pre-wrap;font-size:13px;line-height:1.6;font-family:system-ui,sans-serif">' + escHtml(README_CONTENT.replace('$' + '{VERSION}', APP_VERSION)) + '</div>';
}

// ==================== Toast & Helpers ====================
// v2.15: Layout tab switching (narrow screen only)
function switchLayoutTab(tab) {
  var content = document.querySelector('.main-content');
  var log = document.querySelector('.main-log');
  var tabs = document.querySelectorAll('.layout-tab');
  if (!content || !log) return;
  if (tab === 'content') {
    content.classList.remove('hidden-tab');
    log.classList.add('hidden-tab');
    if (tabs[0]) tabs[0].classList.add('active');
    if (tabs[1]) tabs[1].classList.remove('active');
  } else {
    content.classList.add('hidden-tab');
    log.classList.remove('hidden-tab');
    if (tabs[0]) tabs[0].classList.remove('active');
    if (tabs[1]) tabs[1].classList.add('active');
  }
}

function showToast(msg, type) {
  var toast = E.toast;
  toast.textContent = msg;
  toast.className = 'toast ' + (type || 'info');
  toast.offsetHeight;
  toast.classList.add('show');
  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(function() { toast.classList.remove('show'); }, 3000);
}

function hexId() {
  return 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'.replace(/x/g, function() { return (Math.random() * 16 | 0).toString(16); });
}

function escHtml(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function escapeHtml(s) { return escHtml(s); }

function sleep(ms) { return new Promise(function(resolve) { setTimeout(resolve, ms); }); }


// ============================================================
// v2.14 New Functions
// ============================================================

// ---- GLM System Prompt Management ----
function resetGlmPrompt() {
  if (!confirm('恢复默认系统提示词？当前自定义内容将被清除。')) return;
  var el = document.getElementById('cfgGlmSystemPrompt');
  if (el) el.value = '';
  if (S.config.llmConfig) S.config.llmConfig.systemPrompt = '';
  saveConfig();
  showToast('已恢复默认提示词', 'success');
}

async function previewGlmProcess() {
  saveConfig();
  var g = getEffectiveGlmConfig();
  if (!g.hasKey) { showToast('请先填写 GLM API Key', 'error'); return; }
  var sample = '测试文本：《飞驰人生3》票房15.08亿元，2026年6月17日上线，3.14、50%、×℃';
  showToast('正在测试...', 'info');
  var result = await glmPreprocessText(sample, true);
  if (result) {
    alert('原文：\\n' + sample + '\\n\\n处理后：\\n' + result);
  } else {
    showToast('GLM 调用失败，请检查 API Key', 'error');
  }
}

// ---- Before/After Preview ----
// ==================== v2.27.0 Wizard, Diff Highlight, Mix Sync & Timestamp-Synced BGM Audition ====================
var _auditionCtx = null;
var _auditionVoiceSrc = null;
var _auditionBgmSrc = null;
var _auditionVoiceGain = null;
var _auditionBgmGain = null;
var _auditionPlayingIdx = -1;
var _decodedBgmBuffer = null;
var _decodedBgmSourceB64 = '';
var _editingPreviewIdx = -1;

function simpleStrHash(str) {
  var h = 5381;
  for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return str.length + '_' + h.toString(16);
}

// Compact LCS char-level diff preserving original newlines in origStr
function buildDiffHtmlPair(origStr, subStr) {
  var aRaw = String(origStr || ''), bRaw = String(subStr || '');
  // Strip newlines only for alignment so line wraps in original are not flagged red
  var aChars = [], aMap = [];
  for (var i = 0; i < aRaw.length; i++) {
    if (aRaw[i] !== '\\n' && aRaw[i] !== '\\r') { aChars.push(aRaw[i]); aMap.push(i); }
  }
  var bChars = bRaw.split('');
  var m = aChars.length, n = bChars.length;
  var aDiff = new Uint8Array(aRaw.length);
  var bDiff = new Uint8Array(n);

  if (m * n <= 90000) {
    var dp = new Uint16Array((m + 1) * (n + 1));
    for (var i1 = m - 1; i1 >= 0; i1--) {
      var row = i1 * (n + 1), nextRow = (i1 + 1) * (n + 1);
      for (var j1 = n - 1; j1 >= 0; j1--) {
        if (aChars[i1] === bChars[j1]) dp[row + j1] = dp[nextRow + j1 + 1] + 1;
        else dp[row + j1] = dp[nextRow + j1] >= dp[row + j1 + 1] ? dp[nextRow + j1] : dp[row + j1 + 1];
      }
    }
    var ai = 0, bi = 0;
    while (ai < m && bi < n) {
      if (aChars[ai] === bChars[bi]) { ai++; bi++; }
      else if (dp[(ai + 1) * (n + 1) + bi] >= dp[ai * (n + 1) + bi + 1]) { aDiff[aMap[ai]] = 1; ai++; }
      else { bDiff[bi] = 1; bi++; }
    }
    while (ai < m) { aDiff[aMap[ai]] = 1; ai++; }
    while (bi < n) { bDiff[bi] = 1; bi++; }
  }

  function renderMarked(str, flags) {
    var out = '', inHl = false;
    for (var k = 0; k < str.length; k++) {
      var isD = !!flags[k];
      if (isD && !inHl) { out += '<span class="diff-hl">'; inHl = true; }
      else if (!isD && inHl) { out += '</span>'; inHl = false; }
      out += escHtml(str[k]);
    }
    if (inHl) out += '</span>';
    return out;
  }
  return { origHtml: renderMarked(aRaw, aDiff), subHtml: renderMarked(bRaw, bDiff) };
}

function stopPreviewAudition() {
  if (_auditionVoiceSrc) { try { _auditionVoiceSrc.onended = null; _auditionVoiceSrc.stop(); } catch(e) {} _auditionVoiceSrc = null; }
  if (_auditionBgmSrc) { try { _auditionBgmSrc.stop(); } catch(e) {} _auditionBgmSrc = null; }
  _auditionVoiceGain = null;
  _auditionBgmGain = null;
  _auditionPlayingIdx = -1;
}

function clearAllPreviewAudioCache() {
  stopPreviewAudition();
  S.previewAudioCache = {};
}

function getSegmentVoiceKey(speakerName) {
  var sp = (S.speakerMode === 'multi' && speakerName) ? speakerName : '默认';
  var sid = S.speakerAssignments[sp] || '';
  var vd = S.speakerVoiceData[sp];
  return sp + ':' + (sid || (vd && vd.nvReferenceId) || '');
}

function getValidPreviewAudioCache(segIdx, preparedText, voiceKey) {
  var item = S.previewAudioCache && S.previewAudioCache[segIdx];
  if (!item || !item.audioBlob) return null;
  if (item.preparedText !== preparedText) return null;
  if (voiceKey && item.voiceKey && item.voiceKey !== voiceKey) return null;
  return item;
}

function countValidPreviewAuditions() {
  var cnt = 0;
  for (var i = 0; i < S.previewSegments.length; i++) {
    var seg = S.previewSegments[i];
    if (getValidPreviewAudioCache(i, seg.afterText, getSegmentVoiceKey(seg.speaker))) cnt++;
  }
  return cnt;
}


function syncMediaOptionVisibility() {
  var bgmOn = !!(document.getElementById('cfgBgmEnabled') && document.getElementById('cfgBgmEnabled').checked);
  var introOn = !!(document.getElementById('cfgIntroEnabled') && document.getElementById('cfgIntroEnabled').checked);
  var outroOn = !!(document.getElementById('cfgOutroEnabled') && document.getElementById('cfgOutroEnabled').checked);
  var bb = document.getElementById('bgmConfigBody'); if (bb) bb.style.display = bgmOn ? '' : 'none';
  var ib = document.getElementById('introConfigBody'); if (ib) ib.style.display = introOn ? '' : 'none';
  var ob = document.getElementById('outroConfigBody'); if (ob) ob.style.display = outroOn ? '' : 'none';
}

function onMediaToggleChange(kind) {
  syncMediaOptionVisibility();
  saveConfig();
  syncStep2MediaBars();
  var map = {
    bgm: ['背景音乐', document.getElementById('cfgBgmEnabled')],
    intro: ['片头', document.getElementById('cfgIntroEnabled')],
    outro: ['片尾', document.getElementById('cfgOutroEnabled')]
  };
  var item = map[kind];
  if (item && item[1]) {
    var msg = (item[1].checked ? '启用' : '关闭') + item[0];
    appLog('[操作] ' + msg, 'i');
    showToast('已保存：' + msg, 'success');
  }
}

function syncStep2MediaBars() {
  var c = S.config;
  // 1. Intro bar (only shown if enabled AND an intro asset is selected)
  var introAsset = c.introEnabled ? getSelectedMediaAsset('intro') : null;
  var introBar = document.getElementById('step2IntroBar');
  if (introBar) {
    introBar.style.display = introAsset ? '' : 'none';
    var iName = document.getElementById('step2IntroName');
    if (iName && introAsset) iName.textContent = introAsset.name;
    var iWrap = document.getElementById('introFadeMsWrap');
    var iChk = document.getElementById('cfgIntroFadeEnabled');
    if (iWrap) iWrap.style.display = (iChk && iChk.checked) ? '' : 'none';
  }
  // 2. BGM bar (only shown if enabled AND a BGM asset is selected)
  var bgmAsset = c.bgmEnabled ? getSelectedMediaAsset('bgm') : null;
  var bgmBar = document.getElementById('step2MixBar');
  if (bgmBar) {
    bgmBar.style.display = bgmAsset ? '' : 'none';
    var bName = document.getElementById('step2BgmName');
    if (bName && bgmAsset) bName.textContent = bgmAsset.name;
    var tog = document.getElementById('step2BgmToggle');
    if (tog) { tog.disabled = !bgmAsset; tog.checked = !!bgmAsset; }
  }
  var vvPct = Math.round((c.voiceVolume !== undefined ? c.voiceVolume : 1.0) * 100);
  var bvPct = Math.round(Math.sqrt(c.bgmVolume || 0.126) * 100);
  var dkPct = Math.round((c.bgmDuckDepth !== undefined ? c.bgmDuckDepth : 0.5) * 100);
  var s2v = document.getElementById('step2VoiceVol'), s2vv = document.getElementById('step2VoiceVolVal');
  if (s2v) s2v.value = vvPct; if (s2vv) s2vv.textContent = vvPct + '%';
  var s2b = document.getElementById('step2BgmVol'), s2bv = document.getElementById('step2BgmVolVal');
  if (s2b) s2b.value = bvPct; if (s2bv) s2bv.textContent = bvPct + '%';
  var s2d = document.getElementById('step2DuckDepth'), s2dv = document.getElementById('step2DuckDepthVal');
  if (s2d) s2d.value = dkPct; if (s2dv) s2dv.textContent = dkPct + '%';
  var s2f = document.getElementById('step2FadeMs');
  if (s2f) s2f.value = (c.bgmDuckFadeMs !== undefined ? c.bgmDuckFadeMs : 300);

  // 4. Outro bar (only shown if enabled AND an outro asset is selected)
  var outroAsset = c.outroEnabled ? getSelectedMediaAsset('outro') : null;
  var outroBar = document.getElementById('step2OutroBar');
  if (outroBar) {
    outroBar.style.display = outroAsset ? '' : 'none';
    var oName = document.getElementById('step2OutroName');
    if (oName && outroAsset) oName.textContent = outroAsset.name;
    var oWrap = document.getElementById('outroFadeMsWrap');
    var oChk = document.getElementById('cfgOutroFadeEnabled');
    if (oWrap) oWrap.style.display = (oChk && oChk.checked) ? '' : 'none';
  }
}
function syncStep2MixControls() { syncStep2MediaBars(); }

function onIntroOutroFadeChanged(kind) {
  syncStep2MediaBars();
  saveConfig();
  var label = kind === 'intro' ? '片头淡入淡出' : '片尾淡入淡出';
  var on = kind === 'intro' ? S.config.introFadeEnabled : S.config.outroFadeEnabled;
  var ms = kind === 'intro' ? S.config.introFadeMs : S.config.outroFadeMs;
  appLog('[操作] ' + label + '：' + (on ? ('开启 ' + ms + 'ms') : '关闭'), 'i');
  showToast('已保存：' + label, 'success');
}

function onStep2BgmToggle() {
  if (_auditionPlayingIdx >= 0) {
    playPreviewAudition(_auditionPlayingIdx, true);
  }
}

function onStep2MixSlider() {
  var s2v = document.getElementById('step2VoiceVol');
  var s2b = document.getElementById('step2BgmVol');
  var s2d = document.getElementById('step2DuckDepth');
  if (s2v) { var el1 = document.getElementById('step2VoiceVolVal'); if (el1) el1.textContent = s2v.value + '%'; }
  if (s2b) { var el2 = document.getElementById('step2BgmVolVal'); if (el2) el2.textContent = s2b.value + '%'; }
  if (s2d) { var el3 = document.getElementById('step2DuckDepthVal'); if (el3) el3.textContent = s2d.value + '%'; }
  saveConfig();
  applyLiveAuditionGains();
}

function applyLiveAuditionGains() {
  if (_auditionVoiceGain) _auditionVoiceGain.gain.value = (S.config.voiceVolume !== undefined ? S.config.voiceVolume : 1.0);
  if (_auditionBgmGain) _auditionBgmGain.gain.value = (S.config.bgmVolume || 0.126) * (S.config.bgmDuckDepth || 0.5);
}

function computeSegmentStartOffsetSec(segIdx) {
  var sec = 0;
  var gapSec = ((S.config.segGapMs === undefined ? 150 : parseInt(S.config.segGapMs, 10) || 0) / 1000);
  for (var i = 0; i < segIdx; i++) {
    var c = S.previewAudioCache[i];
    if (c && c.duration > 0) sec += c.duration + gapSec;
    else {
      var len = (S.previewSegments[i] && S.previewSegments[i].afterText ? S.previewSegments[i].afterText.length : 30);
      sec += Math.max(1.2, len / 5.5) + gapSec;
    }
  }
  return sec;
}

// ==================== Strict Step 1 / 2 / 3 Guards (No Toast Spam) ====================
function isStep1Complete() {
  if (!E.textInput || !E.textInput.value.trim()) return false;
  syncSpeakerVoiceCache();
  var list = S.speakerMode === 'multi' ? S.detectedSpeakers : [{ name: '默认' }];
  if (!list.length) return false;
  for (var i = 0; i < list.length; i++) {
    var sp = list[i].name;
    var assignedId = S.speakerAssignments[sp];
    if (!assignedId) return false;
    if (!S.audioSources.some(function(s) { return s.id === assignedId; })) return false;
  }
  return true;
}

function isStep2Complete() {
  if (!S.previewSegments || !S.previewSegments.length) return false;
  for (var i = 0; i < S.previewSegments.length; i++) {
    var seg = S.previewSegments[i];
    var origHas = !!((seg.origText || seg.text || '').trim());
    var subTrim = (seg.afterText || '').trim();
    if (origHas && !subTrim) return false;
    if ((seg.afterText || '').length > 200) return false;
  }
  return true;
}

function updateWizardGuards() {
  var s1Ok = isStep1Complete();
  var s2Ok = s1Ok && isStep2Complete();
  var t1 = document.getElementById('stepTab1');
  var t2 = document.getElementById('stepTab2');
  var t3 = document.getElementById('stepTab3');
  var btnNext1 = document.getElementById('step1NextBtn');
  var btnNext2 = document.getElementById('applyPreviewBtn');

  var lock1 = (S.currentStep === 3);
  var lock2 = !s1Ok || (S.currentStep === 3 && S.isGenerating);
  var lock3 = !s1Ok || !s2Ok;

  if (t1) { t1.disabled = lock1; t1.classList.toggle('locked', lock1); }
  if (t2) { t2.disabled = lock2; t2.classList.toggle('locked', lock2); }
  if (t3) { t3.disabled = lock3; t3.classList.toggle('locked', lock3); }
  if (btnNext1) btnNext1.disabled = !s1Ok;
  if (btnNext2) btnNext2.disabled = !s2Ok;
}

var _typingLogTimer = null;
function onScriptTextInput() {
  updateTextStats();
  var text = E.textInput.value.trim();
  var newHash = simpleStrHash(text + '|' + Math.min(200, S.config.nvMaxChars || 180));
  if (S.previewScriptHash && S.previewScriptHash !== newHash) {
    S.previewScriptHash = '';
    clearAllPreviewAudioCache();
    S.previewSegments = [];
  }
  updateWizardStepperMeta();
  updateWizardGuards();
  clearTimeout(_typingLogTimer);
  _typingLogTimer = setTimeout(function() {
    var t = E.textInput ? E.textInput.value.trim() : '';
    if (t) appLog('[操作] 输入文案：' + t.length + ' 字，' + t.split('\\n').length + ' 行', 'i');
  }, 1500);
}

function updateWizardStepperMeta() {
  var total = S.previewSegments.length;
  var aud = countValidPreviewAuditions();
  var applyTxt = document.getElementById('applyPreviewBtnText');
  if (applyTxt) {
    applyTxt.textContent = aud > 0 ? ('开始合成（跳过已试听 ' + aud + '/' + total + ' 段） >') : '开始合成 >';
  }
  var sumText = document.getElementById('step2SummaryText');
  if (sumText && total > 0) {
    sumText.textContent = '共 ' + total + ' 段，已试听 ' + aud + '/' + total + ' 段';
  }
  updateWizardGuards();
}

function goToStep(stepNum) {
  if (S.isGenerating && stepNum !== 3) return;
  if (S.currentStep === 3 && stepNum === 1) return; // Locked in Step 3; must use 开始新的生成
  if (stepNum === 2 && !isStep1Complete()) return;
  if (stepNum === 3 && (!isStep1Complete() || !isStep2Complete())) return;
  stopPreviewAudition();
  if (stepNum === 2) {
    var text = E.textInput.value.trim();
    var curHash = simpleStrHash(text + '|' + Math.min(200, S.config.nvMaxChars || 180));
    if (!S.previewSegments.length || S.previewScriptHash !== curHash) {
      enterStep2Preview(false);
      return;
    }
    syncStep2MediaBars();
  }
  S.currentStep = stepNum;
  appLog('[操作] 切换至 Step ' + stepNum, 'i');
  for (var n = 1; n <= 3; n++) {
    var panel = document.getElementById('step' + n + 'Panel');
    var tab = document.getElementById('stepTab' + n);
    if (panel) panel.classList.toggle('active', n === stepNum);
    if (tab) { tab.classList.toggle('active', n === stepNum); tab.classList.toggle('done', n < stepNum); }
  }
  updateWizardStepperMeta();
}

function startNewGeneration() {
  if (S.isGenerating) cancelGenerate();
  stopPreviewAudition();
  clearAllPreviewAudioCache();
  S.previewSegments = [];
  S.previewScriptHash = '';
  S.segments = [];
  S.segmentBuffers = [];
  S.segmentDurations = [];
  S.resultWavBlob = null;
  S.resultSrt = '';
  if (E.resultSection) E.resultSection.classList.remove('show');
  if (E.segTable) E.segTable.style.display = 'none';
  if (E.metadataCard) E.metadataCard.style.display = 'none';
  if (E.progressFill) E.progressFill.style.width = '0%';
  S.currentStep = 1;
  for (var n = 1; n <= 3; n++) {
    var panel = document.getElementById('step' + n + 'Panel');
    var tab = document.getElementById('stepTab' + n);
    if (panel) panel.classList.toggle('active', n === 1);
    if (tab) { tab.classList.toggle('active', n === 1); tab.classList.toggle('done', false); }
  }
  appLog('[操作] 开始新的生成，已重置并返回 Step 1', 'i');
  updateWizardStepperMeta();
}

function validateSpeakersAssigned() {
  return isStep1Complete();
}

async function enterStep2Preview(forceReprocess) {
  if (!isStep1Complete()) return;
  var text = E.textInput.value.trim();
  detectSpeakers(text);
  syncSpeakerVoiceCache();
  syncStep2MediaBars();

  S.currentStep = 2;
  for (var n = 1; n <= 3; n++) {
    var panel = document.getElementById('step' + n + 'Panel');
    var tab = document.getElementById('stepTab' + n);
    if (panel) panel.classList.toggle('active', n === 2);
    if (tab) { tab.classList.toggle('active', n === 2); tab.classList.toggle('done', n < 2); }
  }

  var maxChars = Math.min(200, S.config.nvMaxChars || 180);
  var curHash = simpleStrHash(text + '|' + maxChars);
  if (!forceReprocess && S.previewSegments.length > 0 && S.previewScriptHash === curHash) {
    renderStep2PreviewList();
    return;
  }

  E.previewBody.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text2)">正在分段与预处理...</div>';
  clearAllPreviewAudioCache();
  _editingPreviewIdx = -1;

  var segs = [];
  if (S.speakerMode === 'multi') {
    var spGroups = splitTextBySpeakers(text, maxChars);
    for (var gi = 0; gi < spGroups.length; gi++) {
      for (var si = 0; si < spGroups[gi].segments.length; si++) {
        var sg = spGroups[gi].segments[si];
        segs.push({ text: sg.text, origText: sg.origText || sg.text, lines: sg.lines, speaker: spGroups[gi].speaker, afterText: '' });
      }
    }
  } else {
    var plain = splitTextForTTS(text, maxChars);
    segs = plain.map(function(s) { return { text: s.text, origText: s.origText || s.text, lines: s.lines, speaker: '', afterText: '' }; });
  }

  for (var i = 0; i < segs.length; i++) {
    segs[i].afterText = await preprocessTextForTTSSmart(segs[i].text);
  }
  S.previewSegments = segs;
  S.previewScriptHash = curHash;
  renderStep2PreviewList();
}

function renderStep2PreviewList() {
  if (!E.previewBody) return;
  if (!S.previewSegments.length) {
    E.previewBody.innerHTML = '<div style="padding:16px;text-align:center;color:var(--text2)">暂无分段</div>';
    return;
  }
  var spIndexMap = {};
  for (var sdi = 0; sdi < S.detectedSpeakers.length; sdi++) spIndexMap[S.detectedSpeakers[sdi].name] = sdi;

  var html = '';
  for (var i = 0; i < S.previewSegments.length; i++) {
    var seg = S.previewSegments[i];
    var afterLen = (seg.afterText || '').length;
    var charCls = afterLen > 200 ? 'over' : (afterLen > 185 ? 'warn' : '');
    var cached = getValidPreviewAudioCache(i, seg.afterText, getSegmentVoiceKey(seg.speaker));
    var isBusy = !!(S.previewAuditionBusy && S.previewAuditionBusy[i]);
    var spBadge = '', spTextCls = '';
    if (seg.speaker && S.speakerMode === 'multi') {
      var spIdx = spIndexMap[seg.speaker] || 0;
      spBadge = '<span class="seg-speaker sp' + (spIdx % 5) + '">' + escHtml(seg.speaker) + '</span>';
      spTextCls = ' sp-text-' + (spIdx % 5);
    }

    var diff = buildDiffHtmlPair(seg.origText || seg.text, seg.afterText);
    var cardCls = 'preview-seg-card' + (cached ? ' auditioned' : '') + (afterLen > 200 ? ' over-limit' : '');
    html += '<div class="' + cardCls + '" id="previewSegCard_' + i + '">';
    html += '<div class="preview-seg-head">';
    html += '<div class="preview-seg-left"><b>#' + (i + 1) + '</b> ' + spBadge + '<span class="preview-char-badge ' + charCls + '" id="previewCharBadge_' + i + '">' + afterLen + '/200字</span></div>';
    html += '<div class="preview-seg-actions">';
    if (isBusy) {
      html += '<button class="audition-btn" disabled><span class="spinner" style="width:11px;height:11px;border-width:2px"></span> 生成中...</button>';
    } else if (cached) {
      var isPlaying = (_auditionPlayingIdx === i);
      html += '<button class="audition-btn ready" onclick="playPreviewAudition(' + i + ')">' + svgIcon(isPlaying ? 'pause' : 'play') + ' ' + (isPlaying ? '停止' : ('播放 ' + cached.duration.toFixed(1) + 's')) + '</button>';
      html += '<button class="audition-btn danger" onclick="clearPreviewAudition(' + i + ')">' + svgIcon('x') + ' 清除</button>';
    } else {
      html += '<button class="audition-btn" onclick="auditionPreviewSegment(' + i + ')">' + svgIcon('play') + ' 试听</button>';
    }
    html += '</div></div>';

    html += '<div class="preview-diff-grid">';
    html += '<div><div class="preview-col-label"><span>原文（SRT 字幕以此为准）</span></div><div class="preview-box' + spTextCls + '" id="previewOrigBox_' + i + '">' + diff.origHtml + '</div></div>';
    html += '<div><div class="preview-col-label"><span>提交上游（点击编辑）</span></div>';
    if (_editingPreviewIdx === i) {
      html += '<textarea class="preview-edit-area" id="previewEditArea_' + i + '" data-seg-idx="' + i + '" oninput="onPreviewTextEdit(' + i + ', this.value)" onblur="finishPreviewEdit(' + i + ')">' + escHtml(seg.afterText) + '</textarea>';
    } else {
      html += '<div class="preview-box preview-sub-view' + spTextCls + '" id="previewSubView_' + i + '" onclick="startPreviewEdit(' + i + ')">' + diff.subHtml + '</div>';
    }
    html += '</div></div></div>';
  }
  E.previewBody.innerHTML = html;
  updateWizardStepperMeta();
  if (_editingPreviewIdx >= 0) {
    var ta = document.getElementById('previewEditArea_' + _editingPreviewIdx);
    if (ta) { ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; }
  }
}

function startPreviewEdit(segIdx) {
  _editingPreviewIdx = segIdx;
  renderStep2PreviewList();
}

function finishPreviewEdit(segIdx) {
  if (_editingPreviewIdx === segIdx) _editingPreviewIdx = -1;
  renderStep2PreviewList();
}

function onPreviewTextEdit(segIdx, newVal) {
  if (!S.previewSegments[segIdx]) return;
  S.previewSegments[segIdx].afterText = newVal;
  var badge = document.getElementById('previewCharBadge_' + segIdx);
  var card = document.getElementById('previewSegCard_' + segIdx);
  var origBox = document.getElementById('previewOrigBox_' + segIdx);
  var len = newVal.length;
  if (badge) {
    badge.textContent = len + '/200字';
    badge.className = 'preview-char-badge ' + (len > 200 ? 'over' : (len > 185 ? 'warn' : ''));
  }
  if (card) card.classList.toggle('over-limit', len > 200);
  if (origBox) origBox.innerHTML = buildDiffHtmlPair(S.previewSegments[segIdx].origText || S.previewSegments[segIdx].text, newVal).origHtml;
  if (S.previewAudioCache[segIdx] && S.previewAudioCache[segIdx].preparedText !== newVal) {
    delete S.previewAudioCache[segIdx];
  }
  updateWizardStepperMeta();
}

function clearPreviewAudition(segIdx, silent) {
  if (_auditionPlayingIdx === segIdx) stopPreviewAudition();
  if (S.previewAudioCache && S.previewAudioCache[segIdx]) delete S.previewAudioCache[segIdx];
  renderStep2PreviewList();
  if (!silent) showToast('已清除第 ' + (segIdx + 1) + ' 段试听', 'info');
}

async function ensureDecodedBgmBuffer(ctx) {
  var bgmAsset = getSelectedMediaAsset('bgm');
  var b64 = bgmAsset ? bgmAsset.audioBase64 : '';
  if (!b64) return null;
  if (_decodedBgmBuffer && _decodedBgmSourceB64 === b64) return _decodedBgmBuffer;
  var ab = dataUrlToArrayBuffer(b64);
  _decodedBgmBuffer = await ctx.decodeAudioData(ab.slice(0));
  _decodedBgmSourceB64 = b64;
  return _decodedBgmBuffer;
}

async function playPreviewAudition(segIdx, forceRestart) {
  var item = S.previewAudioCache && S.previewAudioCache[segIdx];
  if (!item || !item.audioBuffer) return;
  if (_auditionPlayingIdx === segIdx && !forceRestart) {
    stopPreviewAudition();
    renderStep2PreviewList();
    return;
  }
  stopPreviewAudition();

  if (!_auditionCtx || _auditionCtx.state === 'closed') {
    _auditionCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (_auditionCtx.state === 'suspended') await _auditionCtx.resume();

  var voiceSrc = _auditionCtx.createBufferSource();
  voiceSrc.buffer = item.audioBuffer;
  var voiceGain = _auditionCtx.createGain();
  voiceGain.gain.value = (S.config.voiceVolume !== undefined ? S.config.voiceVolume : 1.0);
  voiceSrc.connect(voiceGain);
  voiceGain.connect(_auditionCtx.destination);
  _auditionVoiceSrc = voiceSrc;
  _auditionVoiceGain = voiceGain;

  var _curBgmAsset = getSelectedMediaAsset('bgm');
  var useBgm = !!(document.getElementById('step2BgmToggle') && document.getElementById('step2BgmToggle').checked && _curBgmAsset && _curBgmAsset.audioBase64);
  var posHint = document.getElementById('step2BgmPosHint');
  if (useBgm) {
    try {
      var bgmBuf = await ensureDecodedBgmBuffer(_auditionCtx);
      if (bgmBuf && bgmBuf.duration > 0) {
        var offsetSec = computeSegmentStartOffsetSec(segIdx);
        var bgmPos = offsetSec % bgmBuf.duration;
        var bgmSrc = _auditionCtx.createBufferSource();
        bgmSrc.buffer = bgmBuf;
        bgmSrc.loop = true;
        var bgmGain = _auditionCtx.createGain();
        var targetVol = (S.config.bgmVolume || 0.126) * (S.config.bgmDuckDepth || 0.5);
        var fadeSec = Math.min((S.config.bgmDuckFadeMs !== undefined ? S.config.bgmDuckFadeMs : 300) / 1000, item.duration / 2);
        var now = _auditionCtx.currentTime;
        bgmGain.gain.setValueAtTime(0.001, now);
        bgmGain.gain.linearRampToValueAtTime(targetVol, now + Math.max(0.02, fadeSec));
        bgmGain.gain.setValueAtTime(targetVol, now + Math.max(0.02, item.duration - fadeSec));
        bgmGain.gain.linearRampToValueAtTime(0.001, now + item.duration);
        bgmSrc.connect(bgmGain);
        bgmGain.connect(_auditionCtx.destination);
        bgmSrc.start(now, bgmPos, item.duration);
        _auditionBgmSrc = bgmSrc;
        _auditionBgmGain = bgmGain;
        var mm = Math.floor(bgmPos / 60), ss = (bgmPos % 60).toFixed(1);
        var posLabel = 'BGM 切入 ' + pad2(mm) + ':' + (bgmPos % 60 < 10 ? '0' : '') + ss;
        if (posHint) posHint.textContent = posLabel;
        appLog('[试听] 段' + (segIdx + 1) + ' 带BGM播放（' + posLabel + '）', 'i');
      }
    } catch(be) { appLog('[试听] BGM 播放失败: ' + be.message, 'w'); }
  } else if (posHint) {
    posHint.textContent = '';
  }

  _auditionPlayingIdx = segIdx;
  voiceSrc.onended = function() {
    stopPreviewAudition();
    renderStep2PreviewList();
  };
  voiceSrc.start(0);
  renderStep2PreviewList();
}

async function auditionPreviewSegment(segIdx) {
  if (!S.previewSegments[segIdx] || S.previewAuditionBusy[segIdx]) return;
  if (!validateSpeakersAssigned()) return;

  var seg = S.previewSegments[segIdx];
  var preparedText = (seg.afterText || '').trim();
  if (!preparedText) { showToast('该段文本为空', 'error'); return; }
  if (preparedText.length > 200) { showToast('超过上游 200 字上限，请精简', 'error'); return; }

  S.previewAuditionBusy[segIdx] = true;
  renderStep2PreviewList();

  try {
    var spName = S.speakerMode === 'multi' ? (seg.speaker || (S.detectedSpeakers[0] && S.detectedSpeakers[0].name) || '默认') : '默认';
    var voiceData = S.speakerVoiceData[spName];
    var refId = await nvCloneVoice(voiceData);
    if (!refId) throw new Error('音色准备失败');
    voiceData.nvReferenceId = refId;

    var waitMs = (S.config.nvWait || 16) * 1000;
    var remainWait = S.nvLastTtsAt ? Math.max(0, waitMs - (Date.now() - S.nvLastTtsAt)) : 0;
    if (remainWait > 400) {
      showToast('冷却等待 ' + Math.ceil(remainWait / 1000) + ' 秒...', 'info');
      await sleep(remainWait);
    }

    appLog('[试听] 生成第 ' + (segIdx + 1) + ' 段 (' + spName + ', ' + preparedText.length + '字)...', 'i');
    var rawBlob = await nvGenerateSegment(preparedText, refId, segIdx, voiceData, function(newRef) { refId = newRef; if (voiceData) voiceData.nvReferenceId = newRef; });
    if (!rawBlob) throw new Error('生成已取消或返回空音频');

    // Decode & apply unified active-RMS loudness equalization immediately for Step 2 audition!
    var actx = new (window.AudioContext || window.webkitAudioContext)();
    var abuf = await actx.decodeAudioData(await rawBlob.arrayBuffer());
    if (S.config.audioHealthCheck !== false) {
      var h = checkSegmentAudioHealth(abuf, preparedText);
      if (!h.ok) appLog('[试听] 段' + (segIdx + 1) + ' 质检提示: ' + h.reason, 'w');
    }
    var eqBuf = equalizeVoiceBuffer(actx, abuf);
    var eqBlob = audioBufferToWav(eqBuf);
    var dur = eqBuf.duration;
    actx.close();

    S.previewAudioCache[segIdx] = {
      audioBlob: eqBlob,
      audioBuffer: eqBuf,
      duration: dur,
      preparedText: preparedText,
      voiceKey: getSegmentVoiceKey(seg.speaker)
    };
    appLog('[试听] 第 ' + (segIdx + 1) + ' 段就绪并已完成响度均衡 (' + dur.toFixed(1) + 's)', 's');
    delete S.previewAuditionBusy[segIdx];
    renderStep2PreviewList();
    playPreviewAudition(segIdx);
  } catch(e) {
    appLog('[试听] 第 ' + (segIdx + 1) + ' 段失败: ' + e.message, 'e');
    showToast('试听失败: ' + e.message, 'error');
    delete S.previewAuditionBusy[segIdx];
    renderStep2PreviewList();
  }
}

function applyPreviewAndGenerate() {
  if (!isStep1Complete() || !isStep2Complete()) return;
  stopPreviewAudition();
  var edits = {};
  for (var i = 0; i < S.previewSegments.length; i++) edits[i] = S.previewSegments[i].afterText;
  S.previewEdits = edits;
  goToStep(3);
  startGenerate();
}



function onGenerateClick() {
  if (!validateSpeakersAssigned()) return;
  goToStep(3);
  startGenerate();
}

// v2.20: One-time dismiss for alternation false positives
var _alternationDismissed = false;
function dismissAlternationWarning() {
  _alternationDismissed = true;
  E.alternationWarning.style.display = 'none';
  appLog('[ALT-DISMISS] 说话人交替警告已忽略', 'i');
}

// ---- Speaker Alternation Check ----
function checkSpeakerAlternation() {
  if (S.speakerMode !== 'multi' || S.segments.length < 2) {
    E.alternationWarning.style.display = 'none';
    return;
  }
  // v2.20: If user previously dismissed, skip check
  if (_alternationDismissed) {
    E.alternationWarning.style.display = 'none';
    return;
  }
  var issues = [];
  for (var i = 1; i < S.segments.length; i++) {
    if (S.segments[i].speaker === S.segments[i-1].speaker) {
      issues.push({ idx: i, speaker: S.segments[i].speaker });
    }
  }
  if (issues.length === 0) {
    E.alternationWarning.style.display = 'none';
    return;
  }
  // Find the "other" speaker
  var otherSpeaker = null;
  for (var j = 0; j < S.detectedSpeakers.length; j++) {
    if (S.detectedSpeakers[j].name !== issues[0].speaker) {
      otherSpeaker = S.detectedSpeakers[j].name;
      break;
    }
  }
  var msg = '检测到 ' + issues.length + ' 处连续同说话人（' + issues[0].speaker + '），可能存在交替遗漏。';
  if (otherSpeaker) {
    msg += '点击"自动交替"将这些段落改为 "' + otherSpeaker + '"。';
  }
  document.getElementById('alternationWarningText').textContent = msg;
  E.alternationWarning.style.display = 'block';
}

function autoFixAlternation() {
  if (S.speakerMode !== 'multi' || S.segments.length < 2) return;
  var speakers = S.detectedSpeakers.map(function(s) { return s.name; });
  if (speakers.length < 2) { showToast('至少需要 2 个说话人', 'error'); return; }
  // Find current speaker of each segment, swap if same as prev
  var curSpeaker = S.segments[0].speaker;
  for (var i = 1; i < S.segments.length; i++) {
    if (S.segments[i].speaker === curSpeaker) {
      // Swap to the other speaker
      var other = speakers.find(function(s) { return s !== curSpeaker; });
      S.segments[i].speaker = other;
      // Also update the speakerVoiceData
      if (S.speakerAssignments[other]) {
        var src = S.audioSources.find(function(s) { return s.id === S.speakerAssignments[other]; });
        if (src) S.speakerVoiceData[other] = buildVoiceDataFromSource(src);
      }
    }
    curSpeaker = S.segments[i].speaker;
  }
  renderSegments();
  checkSpeakerAlternation();
  showToast('已自动交替', 'success');
}

// ---- Voice Volume Normalization ----
function computePeak(buffer) {
  var peak = 0;
  for (var ch = 0; ch < buffer.numberOfChannels; ch++) {
    var data = buffer.getChannelData(ch);
    for (var i = 0; i < data.length; i++) {
      var abs = Math.abs(data[i]);
      if (abs > peak) peak = abs;
    }
  }
  return peak;
}

function computeRms(buffer) {
  var sum = 0;
  var count = 0;
  for (var ch = 0; ch < buffer.numberOfChannels; ch++) {
    var data = buffer.getChannelData(ch);
    for (var i = 0; i < data.length; i++) {
      sum += data[i] * data[i];
      count++;
    }
  }
  return Math.sqrt(sum / Math.max(1, count));
}

function applyGainToBuffer(buffer, gain) {
  // Returns a NEW buffer with gain applied
  var audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  var out = audioCtx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  for (var ch = 0; ch < buffer.numberOfChannels; ch++) {
    var src = buffer.getChannelData(ch);
    var dst = out.getChannelData(ch);
    for (var i = 0; i < src.length; i++) dst[i] = src[i] * gain;
  }
  audioCtx.close();
  return out;
}

function normalizeVoiceBuffers(buffers, speakers, segments) {
  // 1. Peak normalize each buffer to targetPeakDb
  var targetDb = S.config.voiceTargetPeakDb || -3;
  var targetPeak = Math.pow(10, targetDb / 20);
  var peakGains = [];
  for (var i = 0; i < buffers.length; i++) {
    var peak = computePeak(buffers[i]);
    var g = peak > 0 ? Math.min(2, targetPeak / peak) : 1;
    peakGains.push(g);
    buffers[i] = applyGainToBuffer(buffers[i], g);
  }
  // 2. Per-speaker RMS equalize
  if (S.config.speakerRmsEqualize && speakers && segments) {
    var spRms = {};
    var spCount = {};
    for (var j = 0; j < buffers.length; j++) {
      var sp = segments[j] ? (segments[j].speaker || '默认') : '默认';
      if (!spRms[sp]) { spRms[sp] = 0; spCount[sp] = 0; }
      spRms[sp] += computeRms(buffers[j]);
      spCount[sp]++;
    }
    var spAvgRms = {};
    var maxAvg = 0;
    Object.keys(spRms).forEach(function(k) {
      spAvgRms[k] = spRms[k] / Math.max(1, spCount[k]);
      if (spAvgRms[k] > maxAvg) maxAvg = spAvgRms[k];
    });
    Object.keys(spAvgRms).forEach(function(k) {
      var g = maxAvg > 0 ? Math.min(2, maxAvg / spAvgRms[k]) : 1;
      spAvgRms[k] = g;
    });
    for (var k = 0; k < buffers.length; k++) {
      var spk = segments[k] ? (segments[k].speaker || '默认') : '默认';
      if (spAvgRms[spk]) {
        buffers[k] = applyGainToBuffer(buffers[k], spAvgRms[spk]);
      }
    }
    appLog('[NORM] Per-speaker RMS gains: ' + JSON.stringify(spAvgRms), 'i');
  }
  appLog('[NORM] Peak normalize gains: ' + peakGains.map(function(g) { return g.toFixed(3); }).join(', '), 'i');
  return buffers;
}

// ---- BGM Mixing with Sidechain Ducking ----
async function mixBgmIntoVoice(voiceBuffer) {
  var _bgmItem = getSelectedMediaAsset('bgm');
  if (!S.config.bgmEnabled || !_bgmItem || !_bgmItem.audioBase64) return voiceBuffer;
  showToast('正在混入 BGM...', 'info');
  // Decode BGM
  var bgmArrayBuffer = dataUrlToArrayBuffer(_bgmItem.audioBase64);
  var audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  var bgmBuffer;
  try {
    bgmBuffer = await audioCtx.decodeAudioData(bgmArrayBuffer);
  } catch(e) {
    audioCtx.close();
    showToast('BGM 解码失败: ' + e.message, 'error');
    return voiceBuffer;
  }
  var sampleRate = voiceBuffer.sampleRate;
  var channels = Math.max(voiceBuffer.numberOfChannels, bgmBuffer.numberOfChannels);
  var totalDuration = voiceBuffer.duration;
  // Loop BGM if shorter than voice
  var offlineCtx = new OfflineAudioContext(channels, Math.ceil(totalDuration * sampleRate), sampleRate);
  // Voice source
  var voiceSrc = offlineCtx.createBufferSource();
  voiceSrc.buffer = voiceBuffer;
  var voiceGain = offlineCtx.createGain();
  voiceGain.gain.value = 1.0;
  voiceSrc.connect(voiceGain);
  voiceGain.connect(offlineCtx.destination);
  voiceSrc.start(0);
  // BGM source (loop)
  var bgmSrc = offlineCtx.createBufferSource();
  bgmSrc.buffer = bgmBuffer;
  bgmSrc.loop = true;
  var bgmGain = offlineCtx.createGain();
  var bgmVol = S.config.bgmVolume || 0.126;
  var duckDepth = S.config.bgmDuckDepth || 0.5;
  var fadeMs = S.config.bgmDuckFadeMs || 300;
  var fadeSec = fadeMs / 1000;
  // Build ducking automation: BGM at full volume from 0, duck down at voice start, recover at voice end
  bgmGain.gain.setValueAtTime(bgmVol, 0);
  bgmGain.gain.setValueAtTime(bgmVol, 0);
  bgmGain.gain.linearRampToValueAtTime(bgmVol * duckDepth, Math.min(fadeSec, totalDuration));
  // Stay ducked through the voice
  bgmGain.gain.setValueAtTime(bgmVol * duckDepth, Math.max(0, totalDuration - fadeSec));
  bgmGain.gain.linearRampToValueAtTime(bgmVol, totalDuration);
  bgmSrc.connect(bgmGain);
  bgmGain.connect(offlineCtx.destination);
  bgmSrc.start(0);
  var rendered = await offlineCtx.startRendering();
  audioCtx.close();
  return rendered;
}

function dataUrlToArrayBuffer(dataUrl) {
  var base64 = dataUrl.split(',')[1] || dataUrl;
  var binary = atob(base64);
  var bytes = new Uint8Array(binary.length);
  for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

// ---- Intro/Outro Splicing (independent intro & outro fade) ----
async function spliceIntroOutro(mainBuffer) {
  var introAsset = S.config.introEnabled ? getSelectedMediaAsset('intro') : null;
  var outroAsset = S.config.outroEnabled ? getSelectedMediaAsset('outro') : null;
  if ((!introAsset || !introAsset.audioBase64) && (!outroAsset || !outroAsset.audioBase64)) return mainBuffer;
  var audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  var introBuffer = null, outroBuffer = null;
  try {
    if (introAsset && introAsset.audioBase64) {
      introBuffer = await audioCtx.decodeAudioData(dataUrlToArrayBuffer(introAsset.audioBase64));
    }
    if (outroAsset && outroAsset.audioBase64) {
      outroBuffer = await audioCtx.decodeAudioData(dataUrlToArrayBuffer(outroAsset.audioBase64));
    }
  } catch(e) {
    audioCtx.close();
    showToast('片头/片尾解码失败: ' + e.message, 'error');
    return mainBuffer;
  }
  var sampleRate = mainBuffer.sampleRate;
  var channels = mainBuffer.numberOfChannels;
  var introFadeSec = S.config.introFadeEnabled ? Math.max(0, (S.config.introFadeMs || 0) / 1000) : 0;
  var outroFadeSec = S.config.outroFadeEnabled ? Math.max(0, (S.config.outroFadeMs || 0) / 1000) : 0;

  var introDur = introBuffer ? introBuffer.duration : 0;
  var outroDur = outroBuffer ? outroBuffer.duration : 0;
  var totalDuration = introDur + mainBuffer.duration + outroDur;
  var offlineCtx = new OfflineAudioContext(channels, Math.ceil(totalDuration * sampleRate), sampleRate);

  var introSrc = introBuffer ? offlineCtx.createBufferSource() : null;
  var mainSrc = offlineCtx.createBufferSource();
  var outroSrc = outroBuffer ? offlineCtx.createBufferSource() : null;
  if (introSrc) introSrc.buffer = introBuffer;
  mainSrc.buffer = mainBuffer;
  if (outroSrc) outroSrc.buffer = outroBuffer;

  var introGain = offlineCtx.createGain();
  var mainGain = offlineCtx.createGain();
  var outroGain = offlineCtx.createGain();
  var outroStartTime = introDur + mainBuffer.duration;

  if (introSrc) {
    introGain.gain.setValueAtTime(1, 0);
    if (introFadeSec > 0) {
      introGain.gain.setValueAtTime(1, Math.max(0, introDur - introFadeSec));
      introGain.gain.linearRampToValueAtTime(0, introDur);
    }
  }
  if (introSrc && introFadeSec > 0) {
    mainGain.gain.setValueAtTime(0, introDur);
    mainGain.gain.linearRampToValueAtTime(1, introDur + introFadeSec);
  } else {
    mainGain.gain.setValueAtTime(1, introDur);
  }
  if (outroSrc && outroFadeSec > 0) {
    mainGain.gain.setValueAtTime(1, Math.max(introDur + introFadeSec, outroStartTime - outroFadeSec));
    mainGain.gain.linearRampToValueAtTime(0, outroStartTime);
    outroGain.gain.setValueAtTime(0, outroStartTime);
    outroGain.gain.linearRampToValueAtTime(1, outroStartTime + outroFadeSec);
  } else if (outroSrc) {
    outroGain.gain.setValueAtTime(1, outroStartTime);
  }

  if (introSrc) { introSrc.connect(introGain); introGain.connect(offlineCtx.destination); introSrc.start(0); }
  mainSrc.connect(mainGain); mainGain.connect(offlineCtx.destination); mainSrc.start(introDur);
  if (outroSrc) { outroSrc.connect(outroGain); outroGain.connect(offlineCtx.destination); outroSrc.start(outroStartTime); }

  var rendered = await offlineCtx.startRendering();
  audioCtx.close();
  return rendered;
}

// ---- Podcast Metadata Generation ----
async function generateMetadata() {
  var g = getEffectiveGlmConfig();
  if (!g.hasKey) { showToast('请先在设置中填入 GLM API Key', 'error'); return; }
  var text = E.textInput.value.trim();
  if (!text) { showToast('文本为空', 'error'); return; }
  E.genMetadataBtn.disabled = true;
  E.genMetadataBtn.innerHTML = svgIcon('refresh') + ' 正在生成...';
  showToast('正在调用 GLM 生成元数据...', 'info');
  var systemPrompt = '你是一个播客元数据生成助手，专为《娱乐资本论·娱资每日早报》设计。\\\\n'
    + '根据用户提供的播客台词文本（以及可选的原始新闻要点），生成以下三项内容：\\\\n'
    + '\\\\n'
    + '1. title: 标题必须严格遵循格式 "<月份>月<日期>日娱资每日早报：<核心内容概括>"，其中月份和日期从台词中提取（如台词中出现"6月18日"则标题为"6月18日娱资每日早报：<概括>"）。概括部分用 8-15 字简洁表达本期最核心的新闻主题，不要使用"等等""多个"等模糊词，可适当具象化（例如"6月18日娱资每日早报：TikTok短剧分账破亿，黑神话悟空销量破三千万"）。\\\\n'
    + '\\\\n'
    + '2. shownotes: 按以下结构输出（保留"关键词："、"本期主要内容："、"章节速览"、"关于《娱乐资本论》"、"欢迎全平台搜索关注【娱乐资本论】"等小标题，每节之间用空行分隔）：\\\\n'
    + '   关键词：\\\\n'
    + '   <15-20 个中文关键词，逗号分隔，覆盖本期所有新闻的核心名词与产业概念>\\\\n'
    + '   \\\\n'
    + '   本期主要内容：\\\\n'
    + '   <3-5 句中文摘要，概括本期 10 条新闻的核心信息流，体现产业逻辑而非简单罗列>\\\\n'
    + '   \\\\n'
    + '   章节速览\\\\n'
    + '   <按 00:00 / 00:30 / 01:00 等时间戳格式列出 5-8 个章节，每个章节标题对应一组相关新闻>\\\\n'
    + '   \\\\n'
    + '   关于《娱乐资本论》\\\\n'
    + '   <固定栏目介绍：娱乐资本论——中国娱乐产业第一垂直新媒体。我们关注文化的产业融合，影视的真挚表达，互联网娱乐的时代精神。如今，娱乐资本论的关注视角不仅仅局限在影视综、明星经济，现已快速覆盖至微短剧、互联网、电商、营销等多元领域，并致力于产出全网最优质的独家报道。娱乐资本论是北京市文化产业投融资协会会员单位，并与中国网络视听大会、北京国际电影节、上海国际电影节等行业大会展开了长期、深度的合作。>\\\\n'
    + '   \\\\n'
    + '   欢迎全平台搜索关注【娱乐资本论】\\\\n'
    + '\\\\n'
    + '3. tags: 8-12 个中文标签，逗号分隔，覆盖本期新闻涉及的产业领域、公司、产品名、技术概念等。\\\\n'
    + '\\\\n'
    + '严格按 JSON 格式输出：{"title":"...","shownotes":"...","tags":"标签1,标签2,..."}\\\\n'
    + '不要添加解释或 markdown 代码块标记。shownotes 字段内的换行用 \\\\n 表示。';
  try {
    var rawNews = document.getElementById('metadataRawNews') ? document.getElementById('metadataRawNews').value.trim() : '';
    var userContent = '【播客台词文本】\\n' + text.substring(0, 3500);
    if (rawNews) {
      userContent += '\\n\\n【原始新闻要点（用户补充）】\\n' + rawNews.substring(0, 1500);
    }
    var data = await callGlmChat([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent }
    ]);
    if (data.choices && data.choices[0]) {
      var content = data.choices[0].message.content.trim();
      // Strip code fences if present (escape backticks since we are inside template literal)
      var fence = String.fromCharCode(96);
      var fenceRe = new RegExp('^' + fence + fence + fence + 'json\\\\s*', 'i');
      var fenceRe2 = new RegExp('^' + fence + fence + fence + '\\\\s*');
      var fenceRe3 = new RegExp(fence + fence + fence + '\\\\s*$', '');
      content = content.replace(fenceRe, '').replace(fenceRe2, '').replace(fenceRe3, '');
      var parsed = JSON.parse(content);
      document.getElementById('metadataResult').style.display = 'block';
      document.getElementById('metadataTitle').value = parsed.title || '';
      document.getElementById('metadataShownotes').value = parsed.shownotes || '';
      document.getElementById('metadataTags').value = parsed.tags || '';
      showToast('元数据生成完成', 'success');
    } else {
      showToast('GLM 返回异常', 'error');
    }
  } catch(e) {
    showToast('生成失败: ' + e.message, 'error');
  } finally {
    E.genMetadataBtn.disabled = false;
    E.genMetadataBtn.innerHTML = svgIcon('spark') + ' 生成标题/摘要/标签';
  }
}

function copyMetadata() {
  var title = document.getElementById('metadataTitle').value;
  var shownotes = document.getElementById('metadataShownotes').value;
  var tags = document.getElementById('metadataTags').value;
  var text = '标题：' + title + '\\n\\nShownotes：\\n' + shownotes + '\\n\\nTags：' + tags;
  navigator.clipboard.writeText(text).then(function() {
    showToast('已复制到剪贴板', 'success');
  }).catch(function() {
    showToast('复制失败', 'error');
  });
}

// ---- v2.14 downloadWavVoiceOnly ----
function downloadWavVoiceOnly() {
  if (!S.resultWavBlobVoiceOnly) {
    showToast('纯人声版本不可用，请先合成', 'error');
    return;
  }
  var name = (S.projectName || S.downloadTimestamp || 'tts') + '-voiceonly.wav';
  downloadBlob(S.resultWavBlobVoiceOnly, name);
}
</script>
</body>
</html></html>`;
}
