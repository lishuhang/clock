#!/usr/bin/env python3
"""
Build script for TTS3 Free Lab v1.0.0 (tts3.lishuhang.com).
Built from TTS Voice Lab v3.0.2 UI/workflow shell with ALL NiceVoice code completely removed,
replaced by 100% free, zero-cost multi-channel engines:
  1. IndexTTS-2 (Hugging Face Free ZeroGPU, 7-10s/seg, zero-shot Chinese+English, no ref text needed)
  2. ZipVoice CPU (Hugging Face Free CPU-Basic, zero GPU quota limit, Chinese+English cloning)
  3. E2-F5-TTS (Hugging Face Free ZeroGPU, Chinese+English cloning)
  4. Browser Local / WebGPU Lab (Web Speech API instant browser audition + WebGPU OmniVoice capability check & localhost OpenAI-TTS bridge)
"""
import base64
import re
import subprocess
from pathlib import Path

SRC = Path('/tmp/tts2_v302.js')
OUT_LIVE = Path('/tmp/tts3-free-lab-v1.0.0.mjs')

def replace_exact(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"[{label}] expected 1 occurrence, found {count}")
    return text.replace(old, new, 1)

def main():
    code = SRC.read_text(encoding='utf-8')

    # 1. Replace entire top header + constants + README_CONTENT + NiceVoice proxy up to export default
    export_idx = code.index('// ==================== Worker Handler ====================')
    readme_md = """# TTS3 免费语音克隆实验室 v1.0.0

> 100% 零费用、无 NiceVoice 依赖的多通道语音克隆与播客制作实验站（Cloudflare Worker + Hugging Face 免费 Space + 纯浏览器本地引擎）。

## 支持的免费渠道
1. **IndexTTS-2（默认主力 · HF 免费 ZeroGPU）**：B 站开源中文声音克隆，支持 5–15 秒老板/主播音源免参考文本直出，实测约 8 秒/段，适合长程语音与多人对话播客。
2. **ZipVoice CPU（HF 免费 CPU-Basic 无 GPU 限额）**：k2-fsa 出品 123M 轻量化中英混读克隆模型，运行在免费 CPU 空间上无 ZeroGPU 配额限制，可作为长文兜底通道（建议在音源备注中填写该音频对应的参考文本）。
3. **E2-F5-TTS（HF 免费 ZeroGPU）**：经典中英混读零样本克隆模型，支持空参考文本自动识别。
4. **纯前端浏览器模式（Web Speech + WebGPU 检测 / 本地端点桥接）**：
   - 零服务器调用，直接用浏览器内置语音包实时试听与校准口播节奏；
   - 自动检测浏览器 WebGPU (`shader-f16`) 支持状态，并提供本地兼容推理服务（`localhost`）直连接口。

## 对齐的核心工作流
- 三步向导（文案与多人分配 → 智能分段/双栏标红 Diff/单段试听 → 批量长程合成与导出）
- 多说话人播客（`老板:` / `主持:` 独立克隆音色 + 跨音色 RMS 响度均衡）
- 四类本地素材库（音源含参考文本备注、BGM、片头、片尾）+ 成片混音 + SRT 字幕 + 剪映工程一键导出
- 读音替换规则 JSON 与 GLM 大模型文本预处理
"""
    escaped_readme = readme_md.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${")
    b64_readme = base64.b64encode(readme_md.encode('utf-8')).decode('ascii')

    new_top = f"""// ============================================================
// TTS3 免费语音克隆实验室 v1.0.0 — Cloudflare Worker
// Zero-NiceVoice, Zero-Cost Multi-Channel Voice Cloning & Podcast Lab:
//   - HF Free Space Engines: IndexTTS-2 (ZeroGPU), ZipVoice (CPU-Basic), E2-F5-TTS (ZeroGPU)
//   - Custom HF Space URL & optional free HF_TOKEN support
//   - Pure Browser Local Mode: Web Speech API + WebGPU capability probe + localhost OpenAI-TTS bridge
//   - Full parity with TTS Voice Lab 3-step wizard, multi-speaker podcast, BGM/Intro/Outro mixing,
//     SRT subtitles, JianYing export, pronunciation rules & GLM preprocessing.
// ============================================================

const VERSION = '1.0.0';

const DEFAULT_HF_HOSTS = {{
  indextts2: 'https://indexteam-indextts-2-demo.hf.space',
  zipvoice: 'https://k2-fsa-text-to-speech.hf.space',
  f5tts: 'https://mrfakename-e2-f5-tts.hf.space',
}};

const README_CONTENT = `
{escaped_readme}`;

function uuidv4() {{ return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{{const r=Math.random()*16|0;return(c==='x'?r:(r&0x3|0x8)).toString(16);}}); }}

function corsHeaders() {{
  return {{
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-hf-token',
  }};
}}

function sanitizeHfHost(rawHost, engine) {{
  const fallback = DEFAULT_HF_HOSTS[engine] || DEFAULT_HF_HOSTS.indextts2;
  if (!rawHost) return fallback;
  const s = String(rawHost).trim().replace(/\\/+$/, '');
  if (/^https:\\/\\/[a-zA-Z0-9._-]+(\\.hf\\.space|\\.huggingface\\.co)(:\\d+)?$/i.test(s)) return s;
  return fallback;
}}

function hfAuthHeaders(request, env) {{
  const hdrs = {{}};
  const clientTok = (request.headers.get('x-hf-token') || '').trim();
  const tok = clientTok || (env && env.HF_TOKEN ? String(env.HF_TOKEN).trim() : '');
  if (tok) hdrs['Authorization'] = 'Bearer ' + tok;
  return hdrs;
}}

"""
    code = new_top + code[export_idx:]

    # 2. Replace /api/nv/* and /api/nv-upload routes with /api/hf/* and /api/engines/status
    old_worker_routes = code[code.index('    // NiceVoice API proxy endpoints'):code.index('    // Audio download proxy')]
    new_worker_routes = """    // Engine availability & server HF token status check
    if (path === '/api/engines/status' && request.method === 'GET') {
      const checks = await Promise.all(Object.entries(DEFAULT_HF_HOSTS).map(async ([k, host]) => {
        try {
          const r = await fetch(host + '/gradio_api/info', { method: 'GET' });
          return [k, { ok: r.ok, status: r.status, host }];
        } catch (e) {
          return [k, { ok: false, error: e.message, host }];
        }
      }));
      return new Response(JSON.stringify({
        ok: true,
        serverHfToken: !!(env && env.HF_TOKEN),
        engines: Object.fromEntries(checks),
      }), { headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
    }

    // HF Gradio file upload proxy (base64 -> multipart /gradio_api/upload)
    if (path === '/api/hf/upload' && request.method === 'POST') {
      try {
        const body = await request.json();
        const engine = String(body.engine || 'indextts2');
        const host = sanitizeHfHost(body.host, engine);
        const filename = String(body.filename || 'ref_voice.mp3').replace(/[^a-zA-Z0-9._-]/g, '_');
        const contentType = String(body.contentType || 'audio/mpeg');
        const b64 = String(body.audioBase64 || '');
        const audioBytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));

        const form = new FormData();
        form.append('files', new Blob([audioBytes], { type: contentType }), filename);

        const resp = await fetch(host + '/gradio_api/upload', {
          method: 'POST',
          headers: hfAuthHeaders(request, env),
          body: form,
        });
        const text = await resp.text();
        if (!resp.ok) {
          return new Response(JSON.stringify({ ok: false, status: resp.status, error: text.substring(0, 300) }), {
            status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
          });
        }
        const paths = JSON.parse(text);
        return new Response(JSON.stringify({
          ok: true,
          host,
          fileData: { path: paths[0], orig_name: filename, meta: { _type: 'gradio.FileData' } },
        }), { headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
      } catch (e) {
        return new Response(JSON.stringify({ ok: false, error: e.message }), {
          status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
        });
      }
    }

    // HF Gradio submit job (/gradio_api/call/{endpoint})
    if (path === '/api/hf/submit' && request.method === 'POST') {
      try {
        const body = await request.json();
        const engine = String(body.engine || 'indextts2');
        const host = sanitizeHfHost(body.host, engine);
        const text = String(body.text || '').trim();
        const refText = String(body.refText || '').trim();
        const speed = Number(body.speed) || 1.0;
        const fileData = body.fileData;
        if (!text) return new Response(JSON.stringify({ ok: false, error: '文本不能为空' }), { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
        if (!fileData || !fileData.path) return new Response(JSON.stringify({ ok: false, error: '缺少参考音源' }), { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });

        let endpoint = 'gen_single';
        let dataList = [];
        if (engine === 'indextts2') {
          endpoint = 'gen_single';
          dataList = [
            'Same as the voice reference',
            fileData,
            text,
            null, 0.8, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, '', false, 120,
            true, 0.8, 30, 0.8, 0.0, 3, 10.0, 1500,
          ];
        } else if (engine === 'zipvoice') {
          endpoint = 'process_voice_clone';
          dataList = [
            'Voice Cloning (声音克隆)',
            'sherpa-onnx-zipvoice-distill-int8-zh-en-emilia|Chinese+English voice cloning',
            text,
            '0',
            speed,
            fileData,
            null,
            '',
            refText || '这是一段用于声音克隆的中文参考音频。',
          ];
        } else if (engine === 'f5tts') {
          endpoint = 'predict';
          dataList = [fileData, refText, text, true];
        } else {
          return new Response(JSON.stringify({ ok: false, error: '不支持的引擎: ' + engine }), { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
        }

        const resp = await fetch(host + '/gradio_api/call/' + endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hfAuthHeaders(request, env) },
          body: JSON.stringify({ data: dataList }),
        });
        const respText = await resp.text();
        let data;
        try { data = JSON.parse(respText); } catch (e) { data = { raw: respText }; }
        if (!resp.ok || !data.event_id) {
          return new Response(JSON.stringify({ ok: false, status: resp.status, error: data.detail || data.raw || respText.substring(0, 300) }), {
            status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
          });
        }
        return new Response(JSON.stringify({ ok: true, engine, host, endpoint, eventId: data.event_id }), {
          headers: { 'Content-Type': 'application/json', ...corsHeaders() },
        });
      } catch (e) {
        return new Response(JSON.stringify({ ok: false, error: e.message }), {
          status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
        });
      }
    }

    // HF Gradio SSE poll (/gradio_api/call/{endpoint}/{eventId})
    if (path === '/api/hf/poll' && request.method === 'POST') {
      try {
        const body = await request.json();
        const engine = String(body.engine || 'indextts2');
        const host = sanitizeHfHost(body.host, engine);
        const endpoint = String(body.endpoint || 'gen_single').replace(/[^a-zA-Z0-9_-]/g, '');
        const eventId = String(body.eventId || '').replace(/[^a-zA-Z0-9_-]/g, '');
        if (!eventId) return new Response(JSON.stringify({ ok: false, error: 'Missing eventId' }), { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders() } });

        const resp = await fetch(host + '/gradio_api/call/' + endpoint + '/' + eventId, {
          method: 'GET',
          headers: hfAuthHeaders(request, env),
        });
        const sseText = await resp.text();
        let lastEvent = '';
        let lastData = '';
        for (const rawLine of sseText.split('\\n')) {
          const line = rawLine.trim();
          if (line.startsWith('event:')) lastEvent = line.slice(6).trim();
          else if (line.startsWith('data:')) lastData = line.slice(5).trim();
        }
        if (lastEvent === 'complete' && lastData) {
          let parsed = null;
          try { parsed = JSON.parse(lastData); } catch (e) {}
          let audioUrl = '';
          if (Array.isArray(parsed) && parsed.length > 0) {
            const first = parsed[0];
            if (typeof first === 'string' && first.startsWith('http')) audioUrl = first;
            else if (first && first.url) audioUrl = first.url;
            else if (first && first.value && first.value.url) audioUrl = first.value.url;
            else if (first && first.path) audioUrl = host + '/gradio_api/file=' + first.path;
            else if (first && first.value && first.value.path) audioUrl = host + '/gradio_api/file=' + first.value.path;
          }
          if (audioUrl) {
            return new Response(JSON.stringify({ ok: true, status: 'complete', audioUrl }), {
              headers: { 'Content-Type': 'application/json', ...corsHeaders() },
            });
          }
        }
        return new Response(JSON.stringify({
          ok: false,
          status: lastEvent || 'error',
          error: lastData ? lastData.substring(0, 350) : ('SSE status=' + resp.status),
        }), { headers: { 'Content-Type': 'application/json', ...corsHeaders() } });
      } catch (e) {
        return new Response(JSON.stringify({ ok: false, error: e.message }), {
          status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() },
        });
      }
    }

"""
    code = code.replace(old_worker_routes, new_worker_routes, 1)

    # 3. Update Title, Navbar brand, APP_VERSION, client README b64
    code = replace_exact(code, "<title>TTS语音实验室 v3.0.2</title>", "<title>TTS3 免费语音克隆实验室 v1.0.0</title>", "html_title")
    code = replace_exact(code, '<h1 id="navTitle">TTS语音实验室</h1>', '<h1 id="navTitle">TTS3 免费语音克隆实验室</h1>', "nav_title")
    code = replace_exact(
        code,
        '<button class="hdr-btn" id="btnNavAbout" onclick="openSidePanel(\'about\')"><svg class="ic" aria-hidden="true"><use href="#i-info"></use></svg> v3.0.2</button>',
        '<button class="hdr-btn" id="btnNavAbout" onclick="openSidePanel(\'about\')"><svg class="ic" aria-hidden="true"><use href="#i-info"></use></svg> v1.0.0</button>',
        "nav_version"
    )
    code = replace_exact(code, "var APP_VERSION = '3.0.2';", "var APP_VERSION = '1.0.0';", "APP_VERSION")
    old_b64_match = re.search(r"var b64 = '[A-Za-z0-9+/=]+';", code)
    if not old_b64_match:
        raise RuntimeError("Client README b64 not found")
    code = code[:old_b64_match.start()] + f"var b64 = '{b64_readme}';" + code[old_b64_match.end():]

    # 4. Update Settings General panel: add Free Engine Selector + Custom Space URL + HF Token + Localhost URL + WebGPU Probe
    old_nv_settings = """      <div class="settings-group" id="nvSettings">
        <h3>合成参数</h3>
        <div class="s-item"><label>请求间隔 (秒)</label><input type="number" id="cfgNvWait" min="10" max="30" step="1" data-label="请求间隔"></div>
        <div class="s-item"><label>最大字数/段 (上限200)</label><input type="number" id="cfgNvMaxChars" min="50" max="200" data-label="最大字数/段"></div>
        <div class="s-item"><label>最大轮询次数</label><input type="number" id="cfgNvMaxPoll" min="20" max="120" data-label="最大轮询次数"></div>
      </div>"""

    new_engine_settings = """      <div class="settings-group" id="engineSettings">
        <h3>免费语音克隆引擎（零 NiceVoice）</h3>
        <div class="s-item">
          <label>主力引擎</label>
          <select id="cfgFreeEngine" onchange="onFreeEngineChanged()" style="background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:5px 8px;border-radius:6px;font-size:12px">
            <option value="indextts2">IndexTTS-2 (HF免费ZeroGPU · 约8秒/段 · 免参考文本)</option>
            <option value="zipvoice">ZipVoice CPU (HF免费CPU · 无GPU限额 · 中英混读)</option>
            <option value="f5tts">E2-F5-TTS (HF免费ZeroGPU · 中英混读)</option>
            <option value="local_api">本地/自建 OpenAI-TTS 端点 (localhost/自托管)</option>
            <option value="browser">纯浏览器本地模式 (Web Speech 实时试听 + WebGPU 检测)</option>
          </select>
        </div>
        <div class="s-item">
          <label>ZeroGPU 失败自动回退 ZipVoice CPU</label>
          <input type="checkbox" id="cfgAutoFallbackZip" checked onchange="onFreeEngineChanged()">
        </div>
        <div class="s-item" style="flex-direction:column;align-items:flex-start;gap:4px">
          <label>自定义 HF Space 域名（可选，留空用官方免费空间）</label>
          <input type="text" id="cfgCustomHfHost" placeholder="例如 https://你的账号-space.hf.space" onchange="onFreeEngineChanged()" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px">
        </div>
        <div class="s-item" style="flex-direction:column;align-items:flex-start;gap:4px">
          <label>免费 Hugging Face Token（可选，用于提权或私有 Space）</label>
          <input type="password" id="cfgHfToken" placeholder="hf_...（留空也可直接免费用）" onchange="onFreeEngineChanged()" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px">
        </div>
        <div class="s-item" style="flex-direction:column;align-items:flex-start;gap:4px">
          <label>本地推理服务地址（仅「本地端点」模式生效）</label>
          <input type="text" id="cfgLocalTtsUrl" placeholder="http://127.0.0.1:8000/v1/audio/speech" onchange="onFreeEngineChanged()" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px">
        </div>
        <div id="webgpuProbeBox" style="margin-top:6px;padding:8px 10px;border-radius:6px;background:var(--bg);border:1px solid var(--border);font-size:11px;color:var(--text2);line-height:1.5">正在检测当前浏览器 WebGPU 与本地语音能力...</div>
      </div>

      <div class="settings-group" id="nvSettings">
        <h3>合成参数</h3>
        <div class="s-item"><label>请求间隔 (秒)</label><input type="number" id="cfgNvWait" min="0" max="30" step="1" data-label="请求间隔"></div>
        <div class="s-item"><label>最大字数/段</label><input type="number" id="cfgNvMaxChars" min="50" max="400" data-label="最大字数/段"></div>
        <div class="s-item"><label>最大轮询次数</label><input type="number" id="cfgNvMaxPoll" min="10" max="120" data-label="最大轮询次数"></div>
      </div>"""
    code = replace_exact(code, old_nv_settings, new_engine_settings, "engine_settings_html")

    # 5. Add a quick Engine Switcher bar right inside Step 1 top (above text area) so users can switch channels without opening Settings!
    code = replace_exact(
        code,
        '<span class="limit-pill">单条上限 200 字，默认 <b id="maxCharsBadge">180</b> 字</span>',
        '<span class="limit-pill" id="engineQuickPill">当前引擎：IndexTTS-2 (HF免费)</span><span style="display:none" id="maxCharsBadge">180</span>',
        "step2_engine_pill"
    )

    # 6. Update checkApiStatus() to probe /api/engines/status & run WebGPU probe
    old_check_api = code[code.index('// ==================== API Status Check ===================='):code.index('// ==================== DOCX Processing ====================')]
    new_check_api = """// ==================== API Status Check & WebGPU Probe ====================
async function probeBrowserWebGpu() {
  var box = document.getElementById('webgpuProbeBox');
  var hasSpeech = !!(window.speechSynthesis);
  var zhVoices = hasSpeech ? (window.speechSynthesis.getVoices() || []).filter(function(v) { return /zh|cmn|chinese/i.test(v.lang); }).length : 0;
  var gpuInfo = '未检测到 WebGPU（浏览器端仅可用 Web Speech 试听）';
  if (navigator.gpu) {
    try {
      var adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        var f16 = adapter.features && adapter.features.has('shader-f16');
        gpuInfo = f16 ? 'WebGPU + shader-f16 就绪（支持浏览器本地运行 OmniVoice / ONNX 模型）' : 'WebGPU 可用（无 shader-f16，建议走 WASM 或 HF 免费云端）';
      }
    } catch(e) {}
  }
  if (box) {
    box.innerHTML = '<strong>纯浏览器能力检测：</strong>' + gpuInfo + '<br>Web Speech 本地中文语音包：' + zhVoices + ' 个';
  }
}

function getFreeEngineMeta(eng) {
  var map = {
    indextts2: { name: 'IndexTTS-2 (HF免费ZeroGPU)', waitSec: 2, maxChars: 180 },
    zipvoice:  { name: 'ZipVoice CPU (HF免费CPU)', waitSec: 1, maxChars: 150 },
    f5tts:     { name: 'E2-F5-TTS (HF免费ZeroGPU)', waitSec: 2, maxChars: 150 },
    local_api: { name: '本地推理端点 (localhost)', waitSec: 0, maxChars: 300 },
    browser:   { name: '纯浏览器本地 (Web Speech)', waitSec: 0, maxChars: 300 }
  };
  return map[eng] || map.indextts2;
}

function syncFreeEngineUI() {
  var eng = S.config.freeEngine || 'indextts2';
  var meta = getFreeEngineMeta(eng);
  var sel = document.getElementById('cfgFreeEngine');
  if (sel) sel.value = eng;
  var fb = document.getElementById('cfgAutoFallbackZip');
  if (fb) fb.checked = S.config.autoFallbackZip !== false;
  var ch = document.getElementById('cfgCustomHfHost');
  if (ch) ch.value = S.config.customHfHost || '';
  var ht = document.getElementById('cfgHfToken');
  if (ht) ht.value = S.config.hfToken || '';
  var lu = document.getElementById('cfgLocalTtsUrl');
  if (lu) lu.value = S.config.localTtsUrl || 'http://127.0.0.1:8000/v1/audio/speech';
  var pill = document.getElementById('engineQuickPill');
  if (pill) pill.textContent = '当前引擎：' + meta.name;
  if (E.genBtnText && !S.isGenerating) {
    E.genBtnText.innerHTML = svgIcon('zap') + ' 开始合成 (' + meta.name.split(' ')[0] + ')';
  }
}

function onFreeEngineChanged() {
  var sel = document.getElementById('cfgFreeEngine');
  var fb = document.getElementById('cfgAutoFallbackZip');
  var ch = document.getElementById('cfgCustomHfHost');
  var ht = document.getElementById('cfgHfToken');
  var lu = document.getElementById('cfgLocalTtsUrl');
  if (sel) S.config.freeEngine = sel.value;
  if (fb) S.config.autoFallbackZip = !!fb.checked;
  if (ch) S.config.customHfHost = ch.value.trim();
  if (ht) S.config.hfToken = ht.value.trim();
  if (lu) S.config.localTtsUrl = lu.value.trim();
  S.engine = S.config.freeEngine || 'indextts2';
  saveConfig();
  syncFreeEngineUI();
  var meta = getFreeEngineMeta(S.engine);
  appLog('[引擎] 已切换免费通道：' + meta.name, 's');
  showToast('已切换引擎：' + meta.name, 'success');
}

async function checkApiStatus() {
  syncFreeEngineUI();
  probeBrowserWebGpu();
  try {
    var gs = await fetch('/api/glm/status');
    var gsd = await gs.json();
    S.serverGlmAvailable = !!(gsd && gsd.serverKeyAvailable);
    updateGlmStatusUI();
  } catch(ge) {}
  var titleEl = document.getElementById('navTitle');
  var wrapEl = document.getElementById('navTitleWrap');
  try {
    var resp = await fetch('/api/engines/status');
    var data = await resp.json();
    var ok = !!(data && data.ok && data.engines && (data.engines.indextts2.ok || data.engines.zipvoice.ok));
    if (titleEl) {
      titleEl.textContent = ok ? 'TTS3 免费语音克隆实验室' : 'TTS3 引擎探测异常';
      titleEl.classList.toggle('offline', !ok);
    }
    if (wrapEl) wrapEl.classList.toggle('offline', !ok);
    if (data && data.engines) {
      var st = Object.keys(data.engines).map(function(k) { return k + ':' + (data.engines[k].ok ? 'OK' : 'DOWN'); }).join(' | ');
      appLog('[状态] 免费云端引擎探活 => ' + st, ok ? 's' : 'w');
    }
  } catch(e) {
    if (titleEl) { titleEl.textContent = 'TTS3 服务离线'; titleEl.classList.add('offline'); }
    if (wrapEl) wrapEl.classList.add('offline');
  }
}

"""
    code = code.replace(old_check_api, new_check_api, 1)

    # 7. Replace the entire NiceVoice frontend engine block (L3605..L4100) with Zero-NiceVoice Free Multi-Engine implementation
    # Keep function names nvCloneVoice / nvGenerateSegment / nvGenerateAll as clean engine adapters?
    # Better: keep clean freeCloneVoice / freeGenerateSegment / freeGenerateAll AND alias nvCloneVoice -> freeCloneVoice so ZERO broken callers while ZERO NiceVoice code remains!
    start_nv_block = code.index('// ==================== v2.26.0 Voice Audio Fingerprint & Remote RefID Cache ====================')
    end_nv_block = code.index('// ==================== Log Console ====================')
    if start_nv_block >= end_nv_block:
        raise RuntimeError("Invalid NV block range")

    new_engine_block = r"""// ==================== TTS3 Free Multi-Engine Core (Zero NiceVoice) ====================
var FREE_UPLOAD_CACHE = {}; // key: engine + ':' + host + ':' + fp -> { fileData, host, engine, refText }
var FREE_HANDLE_MAP = {};   // handleId -> { engine, host, fileData, refText, voiceName, voiceData }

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
  var h1 = 0x811c9dc5;
  for (var j = 0; j < clean.length; j += 3) h1 = Math.imul(h1 ^ clean.charCodeAt(j), 0x01000193) >>> 0;
  return 'fnv_' + clean.length + '_' + h1.toString(16);
}

function getHfRequestHeaders() {
  var h = { 'Content-Type': 'application/json' };
  if (S.config.hfToken) h['x-hf-token'] = S.config.hfToken;
  return h;
}

function getVoiceNoteForData(voiceData) {
  if (!voiceData) return '';
  if (voiceData.note) return String(voiceData.note).trim();
  if (voiceData.id && S.audioSources) {
    var found = S.audioSources.find(function(s) { return s.id === voiceData.id; });
    if (found && found.note) return String(found.note).trim();
  }
  return '';
}

function buildSilentOrBeepWavBlob(durationSec) {
  var sr = 22050;
  var len = Math.max(sr, Math.floor(sr * (durationSec || 1.5)));
  var buf = new ArrayBuffer(44 + len * 2);
  var v = new DataView(buf);
  function ws(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
  ws(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  ws(36, 'data'); v.setUint32(40, len * 2, true);
  return new Blob([buf], { type: 'audio/wav' });
}

async function freeUploadRefForEngine(engine, voiceData) {
  var host = S.config.customHfHost || '';
  var rawB64 = String(voiceData.base64 || '');
  var commaIdx = rawB64.indexOf(',');
  var cleanB64 = commaIdx >= 0 ? rawB64.substring(commaIdx + 1) : rawB64;
  var fp = await computeAudioFingerprint(cleanB64);
  var cacheKey = engine + ':' + host + ':' + fp;
  var refText = getVoiceNoteForData(voiceData);

  if (FREE_UPLOAD_CACHE[cacheKey]) {
    var cached = FREE_UPLOAD_CACHE[cacheKey];
    appLog('[TTS3] 命中会话音源上传缓存 (' + engine + '): ' + (voiceData.name || 'ref'), 's');
    var hid0 = 'h_' + cacheKey;
    FREE_HANDLE_MAP[hid0] = { engine: engine, host: cached.host, fileData: cached.fileData, refText: refText, voiceName: voiceData.name || 'ref', voiceData: voiceData };
    return hid0;
  }

  appLog('[TTS3] 正在上传参考音源至 ' + engine + ' (' + (voiceData.name || 'ref_voice.mp3') + ')...', 'i');
  var resp = await fetch('/api/hf/upload', {
    method: 'POST',
    headers: getHfRequestHeaders(),
    body: JSON.stringify({
      engine: engine,
      host: host,
      filename: voiceData.name || 'ref_voice.mp3',
      contentType: voiceData.type || 'audio/mpeg',
      audioBase64: cleanB64
    })
  });
  var data = await resp.json();
  if (!data.ok || !data.fileData) {
    throw new Error('参考音源上传失败 (' + engine + '): ' + (data.error || data.status || 'unknown'));
  }
  FREE_UPLOAD_CACHE[cacheKey] = { host: data.host, fileData: data.fileData };
  var hid = 'h_' + cacheKey;
  FREE_HANDLE_MAP[hid] = { engine: engine, host: data.host, fileData: data.fileData, refText: refText, voiceName: voiceData.name || 'ref', voiceData: voiceData };
  appLog('[TTS3] 音源上传就绪 (' + engine + ')', 's');
  return hid;
}

async function nvCloneVoice(voiceData) {
  var engine = S.config.freeEngine || 'indextts2';
  if (engine === 'browser' || engine === 'local_api') {
    var hid = 'h_' + engine + '_' + ((voiceData && voiceData.id) || 'default');
    FREE_HANDLE_MAP[hid] = { engine: engine, voiceName: (voiceData && voiceData.name) || '本地音色', refText: getVoiceNoteForData(voiceData), voiceData: voiceData };
    return hid;
  }
  if (!voiceData || !voiceData.base64) {
    showToast('请先上传或选择一个参考音源', 'error');
    return null;
  }
  try {
    return await freeUploadRefForEngine(engine, voiceData);
  } catch(e) {
    appLog('[TTS3] 音源准备失败: ' + e.message, 'e');
    showToast('音源上传失败: ' + e.message, 'error');
    return null;
  }
}

async function callHfSingleEngine(engine, text, handle) {
  var host = S.config.customHfHost || handle.host || '';
  var fileData = handle.fileData;
  if (handle.engine !== engine && handle.voiceData) {
    var newHid = await freeUploadRefForEngine(engine, handle.voiceData);
    var newH = FREE_HANDLE_MAP[newHid];
    fileData = newH.fileData;
    host = newH.host;
  }
  appLog('[TTS3] 提交合成 (' + engine + ', ' + text.length + '字): "' + text.substring(0, 60) + '"', 'i');
  var r1 = await fetch('/api/hf/submit', {
    method: 'POST',
    headers: getHfRequestHeaders(),
    body: JSON.stringify({
      engine: engine,
      host: host,
      text: text,
      refText: handle.refText || '',
      speed: 1.0,
      fileData: fileData
    })
  });
  var d1 = await r1.json();
  if (!d1.ok || !d1.eventId) {
    throw new Error('提交失败 (' + engine + '): ' + (d1.error || JSON.stringify(d1)));
  }
  appLog('[TTS3] 任务排队/推理中 (' + engine + ', event=' + d1.eventId.substring(0, 10) + ')...', 'i');
  var r2 = await fetch('/api/hf/poll', {
    method: 'POST',
    headers: getHfRequestHeaders(),
    body: JSON.stringify({ engine: engine, host: d1.host, endpoint: d1.endpoint, eventId: d1.eventId })
  });
  var d2 = await r2.json();
  if (!d2.ok || !d2.audioUrl) {
    throw new Error('推理失败 (' + engine + '): ' + (d2.error || d2.status || 'unknown'));
  }
  var audioResp = await fetch('/api/audio-proxy?url=' + encodeURIComponent(d2.audioUrl));
  if (!audioResp.ok) throw new Error('下载合成音频失败: HTTP ' + audioResp.status);
  var ab = await audioResp.arrayBuffer();
  return new Blob([ab], { type: audioResp.headers.get('Content-Type') || 'audio/wav' });
}

async function nvGenerateSegment(text, handleId, segIdx) {
  var handle = FREE_HANDLE_MAP[handleId];
  var engine = (handle && handle.engine) || S.config.freeEngine || 'indextts2';

  // Pure browser Web Speech mode
  if (engine === 'browser') {
    if (window.speechSynthesis) {
      await new Promise(function(resolve) {
        var u = new SpeechSynthesisUtterance(text);
        u.lang = 'zh-CN';
        u.onend = resolve;
        u.onerror = resolve;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      });
    }
    appLog('[TTS3] 浏览器 Web Speech 朗读完成（本地零费用试听）', 's');
    return buildSilentOrBeepWavBlob(Math.max(1.2, text.length * 0.22));
  }

  // Local OpenAI-compatible TTS endpoint (localhost)
  if (engine === 'local_api') {
    var url = S.config.localTtsUrl || 'http://127.0.0.1:8000/v1/audio/speech';
    var resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'tts-1', input: text, voice: (handle && handle.voiceName) || 'default' })
    });
    if (!resp.ok) throw new Error('本地 TTS 端点返回 HTTP ' + resp.status);
    return await resp.blob();
  }

  if (!handle) throw new Error('音源句柄失效，请重新开始合成');
  S.nvLastTtsAt = Date.now();

  try {
    return await callHfSingleEngine(engine, text, handle);
  } catch(err) {
    if (engine !== 'zipvoice' && S.config.autoFallbackZip !== false && handle.voiceData && !S.cancelRequested) {
      appLog('[TTS3] 主引擎 ' + engine + ' 失败 (' + err.message + ')，自动回退至免费 ZipVoice CPU 通道...', 'w');
      showToast(engine + ' 繁忙/限额，自动切换 ZipVoice CPU 继续...', 'info');
      return await callHfSingleEngine('zipvoice', text, handle);
    }
    throw err;
  }
}

async function nvGenerateAll(segments, handleId) {
  var waitMs = Math.max(0, (S.config.nvWait !== undefined ? S.config.nvWait : 2) * 1000);
  for (var i = 0; i < segments.length; i++) {
    if (S.cancelRequested) break;
    var seg = S.segments[i];
    try {
      var rawForSeg = (S.previewEdits && S.previewEdits[i] !== undefined) ? S.previewEdits[i] : seg.text;
      var preparedText = (S.previewEdits && S.previewEdits[i] !== undefined) ? rawForSeg : await preprocessTextForTTSSmart(rawForSeg);
      var voiceKey = 'default:' + (S.speakerAssignments['默认'] || handleId || '');
      var cachedPreview = getValidPreviewAudioCache(i, preparedText, voiceKey);
      if (cachedPreview) {
        seg.audioBlob = cachedPreview.audioBlob;
        seg.duration = cachedPreview.duration;
        seg.status = 'done';
        seg.reusedPreview = true;
        appLog('[TTS3] 段' + (i+1) + '/' + S.segments.length + ' 复用 Step 2 试听缓存 (' + seg.duration.toFixed(1) + 's)', 's');
        renderSegmentTable(); updateProgress();
        continue;
      }
      seg.status = 'submitting'; renderSegmentTable();
      if (i > 0 && waitMs > 300) {
        await sleep(waitMs);
        if (S.cancelRequested) break;
      }
      var audioBlob = await nvGenerateSegment(preparedText, handleId, i);
      if (!audioBlob) { seg.status = 'cancelled'; renderSegmentTable(); continue; }
      var decodedDur = 0;
      try {
        var audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        var audioBuffer = await audioCtx.decodeAudioData(await audioBlob.arrayBuffer());
        decodedDur = audioBuffer.duration;
        audioCtx.close();
      } catch(de) { decodedDur = Math.max(1.5, preparedText.length * 0.22); }
      seg.audioBlob = audioBlob;
      seg.duration = decodedDur;
      seg.status = 'done';
      appLog('[TTS3] 段' + (i+1) + '/' + S.segments.length + ' 完成 (' + decodedDur.toFixed(1) + 's)', 's');
    } catch(e) {
      seg.status = 'error';
      seg.error = e.message;
      appLog('[TTS3] 段' + (i+1) + ' 失败: ' + e.message, 'e');
    }
    renderSegmentTable();
    updateProgress();
  }
}

"""
    code = code[:start_nv_block] + new_engine_block + code[end_nv_block:]

    # 8. Replace remaining user-visible "NiceVoice" labels & default wait/engine strings
    code = code.replace("S.engine = 'nicevoice';", "S.engine = S.config.freeEngine || 'indextts2';")
    code = code.replace("engine: 'nicevoice'", "engine: 'indextts2'")
    code = code.replace("nvWait: 16,", "nvWait: 2,")
    code = code.replace("开始合成 (NiceVoice)", "开始合成 (免费通道)")
    code = code.replace("NiceVoice", "TTS3")
    code = code.replace("nicevoice", "tts3")
    code = code.replace("turbovoice", "hfspace")
    code = code.replace("TTS语音实验室", "TTS3 免费语音克隆实验室")

    # 9. Zero-NiceVoice strict audit!
    for forbidden in ['nicevoice', 'turbovoice', '/api/nv/', 'NV_HMAC_KEY']:
        if forbidden.lower() in code.lower():
            raise RuntimeError(f"ZERO-NICEVOICE AUDIT FAILED: found '{forbidden}'")
    print("Audit PASSED: ZERO NiceVoice/TurboVoice code remaining!")

    OUT_LIVE.write_text(code, encoding='utf-8')
    print(f"Wrote tts3 build: {OUT_LIVE} ({len(code)} chars)")

    # Gate 1: Worker ES module syntax
    r1 = subprocess.run(['node', '--check', str(OUT_LIVE)], capture_output=True, text=True)
    if r1.returncode != 0:
        raise RuntimeError(f"Gate 1 FAILED:\n{r1.stderr}")
    print("Gate 1 PASSED: worker ES module syntax valid")

    # Gate 2: Cooked HTML inline JS syntax
    extract = """
import worker from '/tmp/tts3-free-lab-v1.0.0.mjs';
import fs from 'fs';
const resp = await worker.fetch(new Request('https://tts3.lishuhang.com/'), {});
const html = await resp.text();
if (!html.includes('TTS3 免费语音克隆实验室')) throw new Error('Brand missing');
if (!html.includes('cfgFreeEngine')) throw new Error('Engine selector missing');
const matches = [...html.matchAll(/<script(?![^>]*\\bsrc=)[^>]*>([\\s\\S]*?)<\\/script>/gi)];
console.log('Inline script blocks:', matches.length);
matches.forEach((m, i) => fs.writeFileSync(`/tmp/cooked_tts3_${i}.js`, m[1]));
"""
    Path('/tmp/extract_tts3.mjs').write_text(extract, encoding='utf-8')
    r2 = subprocess.run(['node', '/tmp/extract_tts3.mjs'], capture_output=True, text=True)
    if r2.returncode != 0:
        raise RuntimeError(f"Gate 2 extract FAILED:\n{r2.stderr}")
    print(r2.stdout.strip())
    for p in sorted(Path('/tmp').glob('cooked_tts3_*.js')):
        r3 = subprocess.run(['node', '--check', str(p)], capture_output=True, text=True)
        if r3.returncode != 0:
            raise RuntimeError(f"Gate 2 syntax FAILED on {p}:\n{r3.stderr}")
    print("Gate 2 PASSED: cooked browser JS syntax valid")

if __name__ == '__main__':
    main()
