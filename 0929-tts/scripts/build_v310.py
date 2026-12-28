#!/usr/bin/env python3
"""
Build script for TTS Voice Lab v3.1.0 (from live tts2 v3.0.2).
Adds general-purpose NiceVoice account login & multi-account switching base:
- Backend: /api/nv/auth-status, /api/nv/auth/send-otp, /api/nv/auth/verify-otp,
  /api/nv/auth/detail, /api/nv/auth/logout; dynamic /clone vs /clone2 routing
  with x-nv-account / x-nv-token or Worker Secrets (NV_ACCOUNT, NV_TOKEN).
- Frontend: Navbar account badge, Settings "账号" sub-tab with in-app email OTP
  login (no need to visit nicevoice.org), manual token entry, saved account list
  with one-click switching & quota/health check, JSON import/export for cross-device
  sync, account-scoped voice fingerprint cache, and fail-fast handling for
  70001012 / 70001006 / 20001000.
"""
import base64
import re
import subprocess
from pathlib import Path

SRC = Path('/tmp/tts2_v302.js')
OUT_LIVE = Path('/tmp/tts-voice-lab-v3.1.0.mjs')
OUT_BACKUP = Path('/tmp/tts-voice-lab-v3.1.0-sanitized.js')

def replace_exact(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"[{label}] expected 1 occurrence, found {count}")
    return text.replace(old, new, 1)

def main():
    code = SRC.read_text(encoding='utf-8')

    # 1. Header comment & VERSION
    code = replace_exact(
        code,
        "// TTS语音实验室 v3.0.2 — Cloudflare Worker\n",
        "// TTS语音实验室 v3.1.0 — Cloudflare Worker\n"
        "// v3.1.0: General-purpose NiceVoice account login & multi-account switcher base:\n"
        "//   in-app email OTP login (/login/v2/sendEmailOtp & verifyEmailOtp), saved account\n"
        "//   switcher with /user/detail quota check & JSON import/export, dynamic /clone vs /clone2\n"
        "//   routing, optional Worker Secrets (NV_ACCOUNT/NV_TOKEN), account-scoped fingerprint\n"
        "//   cache, and fail-fast handling for 70001012/70001006/20001000.\n",
        "header_comment"
    )
    code = replace_exact(code, "const VERSION = '3.0.2';", "const VERSION = '3.1.0';", "VERSION")

    # 2. README_CONTENT (worker-side)
    new_readme_md = """# TTS语音实验室 v3.1.0

> 基于 Cloudflare Worker 的浏览端语音克隆 TTS 工具（NiceVoice 单引擎 + 长文本分段合成 + 字幕生成 + 剪映工程导出）。

## 更新日志

### v3.1.0 (2026-12-28)
- **站内邮箱验证码登录（免进官网）**：在「设置 → 账号」中可直接输入邮箱获取并验证 NiceVoice 登录验证码，无需跳转官网即可完成登录并自动保存登录态。
- **通用多账号切换底座**：支持在本地保存多个 NiceVoice 账号（支持邮箱验证码登录或手动填入 Token），一键切换当前生效账号、实时查验登录态与配额、支持 JSON 导入导出以在多终端（台式机/手机/Windows 365）间同步。
- **服务端默认账号支持**：支持在 Cloudflare Worker Secret 配置 `NV_ACCOUNT` 与 `NV_TOKEN` 作为团队默认共享账号，凭据不落前端。
- **自动 `/clone` 与 `/clone2` 路由 + 音色缓存隔离**：已登录态自动走 `/clone2/*` 签名转发并按账号隔离 SHA-256 音源指纹缓存，切号不串音色；游客态保持 `/clone/*` 兼容。
- **限额/登录过期快速失败提示**：遇到 `70001012`（游客每日上限）、`70001006`（账号配额用尽）或 `20001000`（登录过期）立即中止并给出明确中文提示，避免无意义重试触发限流；支持将分段字数上限调至 1,000 字（适配付费套餐）。

### v3.0.2 (2026-12-25)
- **修复 NiceVoice 合成报错 70001007**：上游 `/clone/tts` 升级为强制校验 HMAC-SHA256 签名并将 `x-code` 由 `110` 升至 `117`（附带 `x-timezone-offset`）。统一通过 `nvProxy` 签名转发 `/clone/tts` 与 `/clone/getItemByTaskSn`，并增加 `audioUrl2` 下载兜底。

### v3.0.1 (2026-12-11)
- **品牌与版本统一**、Step 1 多格式文档导入（`.docx`/`.md`/`.txt`）、全素材备注编辑、修复 Step 2 带 BGM 试听与成片混音。

### v2.29.0 ~ v2.25.0 (2026-12-09 ~ 12-10)
- 设置面板拆分、读音规则 JSON 化与大模型预处理、四类素材统一管理、横排三步向导、Step 2 双栏标红 diff、SHA-256 音源指纹缓存。
"""
    old_readme_match = re.search(r"const README_CONTENT = `[\s\S]*?`;", code)
    if not old_readme_match:
        raise RuntimeError("README_CONTENT block not found")
    escaped_readme = new_readme_md.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${")
    code = code[:old_readme_match.start()] + f"const README_CONTENT = `\n{escaped_readme}`;" + code[old_readme_match.end():]

    # Also update client-side base64 README_CONTENT
    b64_readme = base64.b64encode(new_readme_md.encode('utf-8')).decode('ascii')
    old_b64_match = re.search(r"var b64 = '[A-Za-z0-9+/=]+';", code)
    if not old_b64_match:
        raise RuntimeError("Client-side README b64 not found")
    code = code[:old_b64_match.start()] + f"var b64 = '{b64_readme}';" + code[old_b64_match.end():]

    # 3. CORS headers: allow x-nv-account, x-nv-token, x-nv-auth-mode
    code = replace_exact(
        code,
        "'Access-Control-Allow-Headers': 'Content-Type, x-appid, x-code, x-os, x-ts, x-account, x-sign, x-token',",
        "'Access-Control-Allow-Headers': 'Content-Type, x-appid, x-code, x-os, x-ts, x-account, x-sign, x-token, x-nv-account, x-nv-token, x-nv-auth-mode',",
        "corsHeaders"
    )

    # 4. Upgrade nvHeaders, nvProxy, and add resolveNvAuth
    old_nv_helpers = """async function nvHeaders(bodyObj, account) {
  const ts = Date.now().toString();
  const sign = await nvSign(bodyObj, ts, account || '');
  return {
    'Content-Type': 'application/json',
    'x-os': 'web',
    'x-appid': NV_APP_ID,
    'x-code': NV_APP_CODE,
    'x-timezone-offset': '480',
    'x-ts': ts,
    'x-account': account || '',
    'x-sign': sign,
    'x-token': 'token',
  };
}

// ==================== NiceVoice API Proxy ====================
async function nvProxy(path, bodyObj, account) {
  const headers = await nvHeaders(bodyObj, account);
  const resp = await fetch(NV_API_BASE + path, {
    method: 'POST',
    headers,
    body: JSON.stringify(bodyObj),
  });
  const text = await resp.text();
  let data;
  try { data = JSON.parse(text); } catch(e) { data = { code: resp.status, raw: text }; }
  return new Response(JSON.stringify(data), {
    status: resp.status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders() },
  });
}"""

    new_nv_helpers = """async function nvHeaders(bodyObj, account, token) {
  const ts = Date.now().toString();
  const acct = account ? String(account) : '';
  const sign = await nvSign(bodyObj, ts, acct);
  return {
    'Content-Type': 'application/json',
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
}"""
    code = replace_exact(code, old_nv_helpers, new_nv_helpers, "nv_helpers")

    # 5. Update /api/nv/* routing & add /api/nv/auth/* endpoints
    old_nv_route = """    // NiceVoice API proxy endpoints
    if (path.startsWith('/api/nv/')) {
      try {
        const nvPath = '/clone' + path.substring(7); // /api/nv/getUploadUrl -> /clone/getUploadUrl
        const bodyText = await request.text();
        const bodyObj = bodyText ? JSON.parse(bodyText) : {};
        // Log TTS requests for debugging
        if (nvPath === '/clone/tts' && bodyObj.text) {
          console.log('[NV-PROXY] TTS text="' + String(bodyObj.text).substring(0, 100) + '" (len=' + String(bodyObj.text).length + ') refId=' + bodyObj.referenceId);
        }
        // v3.0.2: All NV endpoints (including /clone/tts and /clone/getItemByTaskSn) now require HMAC-SHA256 signing + x-code 117
        return await nvProxy(nvPath, bodyObj, '');
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), {
          status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
        });
      }
    }"""

    new_nv_route = """    // NiceVoice server-side default auth availability check (never exposes credentials)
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
    }"""
    code = replace_exact(code, old_nv_route, new_nv_route, "nv_route")

    # 6. HTML Title, Navbar Account Pill + Version, APP_VERSION
    code = replace_exact(code, "<title>TTS语音实验室 v3.0.2</title>", "<title>TTS语音实验室 v3.1.0</title>", "html_title")
    code = replace_exact(
        code,
        '    <button class="hdr-btn" id="btnNavConsole" onclick="openSidePanel(\'console\')"><svg class="ic" aria-hidden="true"><use href="#i-term"></use></svg> 控制台</button>\n'
        '    <button class="hdr-btn" id="btnNavHistory" onclick="openSidePanel(\'history\')"><svg class="ic" aria-hidden="true"><use href="#i-history"></use></svg> 历史</button>\n'
        '    <button class="hdr-btn" id="btnNavSettings" onclick="openSidePanel(\'settings\')"><svg class="ic" aria-hidden="true"><use href="#i-gear"></use></svg> 设置</button>\n'
        '    <button class="hdr-btn" id="btnNavAbout" onclick="openSidePanel(\'about\')"><svg class="ic" aria-hidden="true"><use href="#i-info"></use></svg> v3.0.2</button>',
        '    <button class="hdr-btn" id="btnNavAccount" onclick="openAccountSettings()" title="切换或登录 NiceVoice 账号"><svg class="ic" aria-hidden="true"><use href="#i-user"></use></svg> <span id="navAccountLabel">游客模式</span></button>\n'
        '    <button class="hdr-btn" id="btnNavConsole" onclick="openSidePanel(\'console\')"><svg class="ic" aria-hidden="true"><use href="#i-term"></use></svg> 控制台</button>\n'
        '    <button class="hdr-btn" id="btnNavHistory" onclick="openSidePanel(\'history\')"><svg class="ic" aria-hidden="true"><use href="#i-history"></use></svg> 历史</button>\n'
        '    <button class="hdr-btn" id="btnNavSettings" onclick="openSidePanel(\'settings\')"><svg class="ic" aria-hidden="true"><use href="#i-gear"></use></svg> 设置</button>\n'
        '    <button class="hdr-btn" id="btnNavAbout" onclick="openSidePanel(\'about\')"><svg class="ic" aria-hidden="true"><use href="#i-info"></use></svg> v3.1.0</button>',
        "navbar_buttons"
    )
    code = replace_exact(code, "var APP_VERSION = '3.0.2';", "var APP_VERSION = '3.1.0';", "APP_VERSION")

    # Add #i-user SVG symbol if not already present
    if 'id="i-user"' not in code:
        code = replace_exact(
            code,
            '<symbol id="i-info"',
            '<symbol id="i-user" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></symbol>\n  <symbol id="i-info"',
            "svg_user_icon"
        )

    # 7. Settings panel: add "账号" sub-tab button & allow cfgNvMaxChars up to 1000
    code = replace_exact(
        code,
        '      <button type="button" class="sub-tab-btn active" id="subTabGeneralBtn" onclick="switchSettingsSubTab(\'general\')">通用</button>\n'
        '      <button type="button" class="sub-tab-btn" id="subTabRulesBtn" onclick="switchSettingsSubTab(\'rules\')">读音替换规则</button>',
        '      <button type="button" class="sub-tab-btn active" id="subTabGeneralBtn" onclick="switchSettingsSubTab(\'general\')">通用</button>\n'
        '      <button type="button" class="sub-tab-btn" id="subTabAccountsBtn" onclick="switchSettingsSubTab(\'accounts\')">账号</button>\n'
        '      <button type="button" class="sub-tab-btn" id="subTabRulesBtn" onclick="switchSettingsSubTab(\'rules\')">读音替换规则</button>',
        "settings_subtabs_btns"
    )
    code = replace_exact(
        code,
        '<div class="s-item"><label>最大字数/段 (上限200)</label><input type="number" id="cfgNvMaxChars" min="50" max="200" data-label="最大字数/段"></div>',
        '<div class="s-item"><label>最大字数/段 (免费200/付费1000)</label><input type="number" id="cfgNvMaxChars" min="50" max="1000" data-label="最大字数/段"></div>',
        "cfgNvMaxChars_max"
    )

    # 8. Insert settingsSubAccounts HTML right before </div><!-- /stabSettings -->
    accounts_html = """
    <!-- Accounts Sub-Tab (v3.1.0) -->
    <div id="settingsSubAccounts" style="display:none">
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
  </div><!-- /stabSettings -->"""
    code = replace_exact(code, "    </div><!-- /settingsSubRules -->\n  </div><!-- /stabSettings -->", "    </div><!-- /settingsSubRules -->\n" + accounts_html, "settingsSubAccounts_html")

    # 9. Update switchSettingsSubTab to support 'accounts'
    old_switch_sub = """function switchSettingsSubTab(sub) {
  _currentSettingsSubTab = sub === 'rules' ? 'rules' : 'general';
  var g = document.getElementById('settingsSubGeneral');
  var r = document.getElementById('settingsSubRules');
  var bg = document.getElementById('subTabGeneralBtn');
  var br = document.getElementById('subTabRulesBtn');
  if (g) g.style.display = _currentSettingsSubTab === 'general' ? '' : 'none';
  if (r) r.style.display = _currentSettingsSubTab === 'rules' ? '' : 'none';
  if (bg) bg.classList.toggle('active', _currentSettingsSubTab === 'general');
  if (br) br.classList.toggle('active', _currentSettingsSubTab === 'rules');
  if (_currentSettingsSubTab === 'rules') renderTtsRules();
}"""
    new_switch_sub = """function switchSettingsSubTab(sub) {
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
}"""
    code = replace_exact(code, old_switch_sub, new_switch_sub, "switchSettingsSubTab")

    # 10. Inject Account Manager JS + nvFetch helper right before checkApiStatus
    account_manager_js = r"""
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

function renderNvAccountBadge() {
  var el = document.getElementById('navAccountLabel');
  if (!el) return;
  var act = getActiveNvAccount();
  if (act.mode === 'custom') {
    var shortName = act.label || act.email || act.id;
    if (shortName.length > 14) shortName = shortName.substring(0, 12) + '…';
    el.textContent = shortName;
  } else if (act.mode === 'server') {
    el.textContent = '服务器账号';
  } else {
    el.textContent = '游客模式';
  }
}

function switchNvAccount(targetId) {
  var store = loadNvAccountStore();
  store.activeId = targetId || 'guest';
  saveNvAccountStore(store);
  // Reset in-memory session voice cache so new account uses its own /clone2 referenceIds
  if (S.nvVoiceCache) S.nvVoiceCache = {};
  if (S.nvVerifiedRefs) S.nvVerifiedRefs = {};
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
      headers: { 'Content-Type': 'application/json' },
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
    var msg = (data && data.msg && (data.msg.toastZh || data.msg.toast)) || ('发送失败 code=' + (data && data.code));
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
      headers: { 'Content-Type': 'application/json' },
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
      var msg = (data && data.msg && (data.msg.toastZh || data.msg.toast)) || ('验证失败 code=' + (data && data.code));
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
      var safeId = escapeHtml(a.id);
      var safeLbl = escapeHtml(a.label || a.email || a.id);
      var safeSub = escapeHtml((a.email && a.email !== a.label ? a.email + ' · ' : '') + 'ID:' + a.id.substring(0, 8) + (a.detailText ? (' · ' + a.detailText) : ''));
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
"""
    code = replace_exact(
        code,
        "// ==================== API Status Check ====================\nasync function checkApiStatus() {",
        account_manager_js + "\n// ==================== API Status Check ====================\nasync function checkApiStatus() {",
        "inject_account_manager_js"
    )

    # 11. Fetch /api/nv/auth-status inside checkApiStatus and render badge
    code = replace_exact(
        code,
        "    S.serverGlmAvailable = !!(gsd && gsd.serverKeyAvailable);\n    updateGlmStatusUI();\n  } catch(ge) {}",
        "    S.serverGlmAvailable = !!(gsd && gsd.serverKeyAvailable);\n    updateGlmStatusUI();\n  } catch(ge) {}\n"
        "  try {\n"
        "    var nas = await fetch('/api/nv/auth-status');\n"
        "    var nasd = await nas.json();\n"
        "    S.serverNvAuthAvailable = !!(nasd && nasd.serverAuthAvailable);\n"
        "  } catch(ne) { S.serverNvAuthAvailable = false; }\n"
        "  renderNvAccountBadge();",
        "checkApiStatus_nv_auth"
    )

    # 12. Scope nvFpCacheGet/Set/Delete by active account so switching accounts never reuses another account's refId
    old_fp_fns = """function nvFpCacheGet(fp) {
  if (!fp) return null;
  var map = nvFpCacheLoad();
  return (map[fp] && map[fp].referenceId) ? map[fp].referenceId : null;
}

function nvFpCacheSet(fp, referenceId, name) {
  if (!fp || !referenceId) return;
  var map = nvFpCacheLoad();
  map[fp] = { referenceId: referenceId, name: name || '', updatedAt: Date.now() };
  nvFpCacheSave(map);
}

function nvFpCacheDelete(fp) {
  if (!fp) return;
  var map = nvFpCacheLoad();
  if (map[fp]) { delete map[fp]; nvFpCacheSave(map); }
}"""

    new_fp_fns = """function nvFpCacheKey(fp) {
  return getNvAccountScope() + ':' + fp;
}

function nvFpCacheGet(fp) {
  if (!fp) return null;
  var map = nvFpCacheLoad();
  var scoped = nvFpCacheKey(fp);
  if (map[scoped] && map[scoped].referenceId) return map[scoped].referenceId;
  if (getNvAccountScope() === 'guest' && map[fp] && map[fp].referenceId) return map[fp].referenceId;
  return null;
}

function nvFpCacheSet(fp, referenceId, name) {
  if (!fp || !referenceId) return;
  var map = nvFpCacheLoad();
  map[nvFpCacheKey(fp)] = { referenceId: referenceId, name: name || '', updatedAt: Date.now() };
  nvFpCacheSave(map);
}

function nvFpCacheDelete(fp) {
  if (!fp) return;
  var map = nvFpCacheLoad();
  var scoped = nvFpCacheKey(fp);
  var changed = false;
  if (map[scoped]) { delete map[scoped]; changed = true; }
  if (getNvAccountScope() === 'guest' && map[fp]) { delete map[fp]; changed = true; }
  if (changed) nvFpCacheSave(map);
}"""
    code = replace_exact(code, old_fp_fns, new_fp_fns, "nvFpCache_scoping")

    # 13. Route all frontend /api/nv/* calls through getNvAuthHeaders()
    # Replace exact headers: { 'Content-Type': 'application/json' } inside /api/nv/ fetch blocks
    nv_fetch_pattern = re.compile(
        r"(fetch\('/api/nv/[^']+',\s*\{\s*method:\s*'POST',\s*headers:\s*)\{\s*'Content-Type':\s*'application/json'\s*\}"
    )
    matches = nv_fetch_pattern.findall(code)
    if len(matches) < 8:
        raise RuntimeError(f"Expected >=8 /api/nv/ fetch calls, found {len(matches)}")
    code = nv_fetch_pattern.sub(r"\1getNvAuthHeaders()", code)
    print(f"Upgraded {len(matches)} frontend /api/nv/* fetch calls to attach auth headers")

    # 14. Fail-fast error handling in nvGenerateSegment for 70001012 / 70001006 / 20001000 & 1000-char support
    old_gen_check = """      // v2.26.0: Enforce upstream 200-char hard ceiling & record timestamp for smart cooldown
      if (text && text.length > 200) {
        appLog('[NV] 警告：预处理后文本长度 ' + text.length + ' 超过上游 200 字上限，自动截断至 200 字内', 'w');
        text = text.substring(0, 200);
      }"""
    new_gen_check = """      // v3.1.0: Respect configured ceiling (200 for guest/free, up to 1000 for paid logged-in accounts)
      var _nvAct = getActiveNvAccount();
      var _hardCap = (_nvAct.mode !== 'guest' && S.config.nvMaxChars > 200) ? Math.min(1000, S.config.nvMaxChars) : 200;
      if (text && text.length > _hardCap) {
        appLog('[NV] 警告：预处理后文本长度 ' + text.length + ' 超过上限 ' + _hardCap + ' 字，自动截断', 'w');
        text = text.substring(0, _hardCap);
      }"""
    code = replace_exact(code, old_gen_check, new_gen_check, "nvGenerateSegment_cap")

    old_err_check = """      if (!data1.data || !data1.data.taskSn) {
        throw new Error('TTS提交失败: ' + JSON.stringify(data1));
      }"""
    new_err_check = """      if (data1.code === 70001012) {
        var eGuest = new Error('今日游客配音次数已用完（70001012），请点右上角「账号」登录或切换 NiceVoice 邮箱账号后重试');
        eGuest.noRetry = true;
        throw eGuest;
      }
      if (data1.code === 70001006) {
        var eQuota = new Error('当前账号配额已用完（70001006），请在「设置 → 账号」切换其他账号或升级套餐');
        eQuota.noRetry = true;
        throw eQuota;
      }
      if (data1.code === 20001000) {
        var eExp = new Error('当前账号登录态已过期（20001000），请在「设置 → 账号」重新验证登录或切换账号');
        eExp.noRetry = true;
        throw eExp;
      }
      if (!data1.data || !data1.data.taskSn) {
        throw new Error('TTS提交失败: ' + JSON.stringify(data1));
      }"""
    code = replace_exact(code, old_err_check, new_err_check, "nvGenerateSegment_failfast")

    old_catch = """    } catch(e) {
      retries++;
      if (retries > maxRetries) throw e;
      await sleep(2000 * retries);
    }"""
    new_catch = """    } catch(e) {
      if (e && e.noRetry) throw e;
      retries++;
      if (retries > maxRetries) throw e;
      await sleep(2000 * retries);
    }"""
    code = replace_exact(code, old_catch, new_catch, "nvGenerateSegment_catch")

    # Write live build
    OUT_LIVE.write_text(code, encoding='utf-8')
    print(f"Wrote live build: {OUT_LIVE} ({len(code)} chars)")

    # Gate 1: worker ES module syntax
    res = subprocess.run(['node', '--check', str(OUT_LIVE)], capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Gate 1 FAILED:\n{res.stderr}")
    print("Gate 1 PASSED: worker ES module syntax valid")

    # Gate 2: cooked HTML inline JS syntax
    extract_js = """
import worker from '/tmp/tts-voice-lab-v3.1.0.mjs';
import fs from 'fs';
const resp = await worker.fetch(new Request('https://tts2.lishuhang.com/'), {});
const html = await resp.text();
if (!html.includes('v3.1.0')) throw new Error('v3.1.0 missing');
if (!html.includes('settingsSubAccounts')) throw new Error('settingsSubAccounts missing');
if (!html.includes('nvSendEmailOtp')) throw new Error('nvSendEmailOtp missing');
const matches = [...html.matchAll(/<script(?![^>]*\\bsrc=)[^>]*>([\\s\\S]*?)<\\/script>/gi)];
console.log('Inline script blocks:', matches.length);
matches.forEach((m, i) => fs.writeFileSync(`/tmp/cooked_v310_${i}.js`, m[1]));
"""
    Path('/tmp/extract_v310.mjs').write_text(extract_js, encoding='utf-8')
    res2 = subprocess.run(['node', '/tmp/extract_v310.mjs'], capture_output=True, text=True)
    if res2.returncode != 0:
        raise RuntimeError(f"Gate 2 extract FAILED:\n{res2.stderr}")
    print(res2.stdout.strip())
    for p in sorted(Path('/tmp').glob('cooked_v310_*.js')):
        r = subprocess.run(['node', '--check', str(p)], capture_output=True, text=True)
        if r.returncode != 0:
            raise RuntimeError(f"Gate 2 syntax FAILED on {p}:\n{r.stderr}")
    print("Gate 2 PASSED: cooked browser JS syntax valid")

    # Sanitized backup
    sanitized = re.sub(
        r"const NV_HMAC_KEY = '[^']+';",
        "const NV_HMAC_KEY = '<REDACTED>';",
        code
    )
    if "const NV_HMAC_KEY = '<REDACTED>';" not in sanitized:
        raise RuntimeError("Sanitization failed")
    OUT_BACKUP.write_text(sanitized, encoding='utf-8')
    print(f"Wrote sanitized backup: {OUT_BACKUP} ({len(sanitized)} chars)")

if __name__ == '__main__':
    main()
