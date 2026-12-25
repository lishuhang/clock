#!/usr/bin/env python3
"""
Build script for TTS Voice Lab v3.0.2 (from live tts2 v3.0.1).
Fixes NiceVoice upstream /clone/tts 70001007 error by restoring HMAC-SHA256 signing
on /clone/tts and /clone/getItemByTaskSn, updating x-code 110 -> 117, adding
x-timezone-offset: 480, and adding audioUrl2 fallback.
"""
import re
import subprocess
import sys
from pathlib import Path

SRC = Path('/tmp/tts2_worker.js')
OUT_LIVE = Path('/tmp/tts-voice-lab-v3.0.2.js')
OUT_BACKUP = Path('/tmp/repo_clock/0929-tts/For_Agents/backups/tts-voice-lab-v3.0.2.js')

def replace_exact(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"[{label}] expected 1 occurrence, found {count}")
    return text.replace(old, new, 1)

def main():
    code = SRC.read_text(encoding='utf-8')

    # 1. Header comment
    code = replace_exact(
        code,
        "// TTS语音实验室 v3.0.1 — Cloudflare Worker\n",
        "// TTS语音实验室 v3.0.2 — Cloudflare Worker\n"
        "// v3.0.2: Fix NiceVoice /clone/tts code 70001007 (upstream now enforces HMAC-SHA256 signing\n"
        "//   on /clone/tts & /clone/getItemByTaskSn and bumped x-code 110 -> 117 with x-timezone-offset);\n"
        "//   removed v2.19 unsigned bypass so all /api/nv/* calls use nvProxy, added audioUrl2 fallback.\n",
        "header_comment"
    )

    # 2. VERSION & NV_APP_CODE constants
    code = replace_exact(code, "const VERSION = '3.0.1';", "const VERSION = '3.0.2';", "VERSION")
    code = replace_exact(code, "const NV_APP_CODE = '110';", "const NV_APP_CODE = '117';", "NV_APP_CODE")

    # 3. README_CONTENT headline & changelog
    code = replace_exact(
        code,
        "# TTS语音实验室 v3.0.1\n",
        "# TTS语音实验室 v3.0.2\n",
        "readme_title"
    )
    code = replace_exact(
        code,
        "## 更新日志\n\n### v3.0.1 (2026-12-11)\n",
        "## 更新日志\n\n"
        "### v3.0.2 (2026-12-25)\n"
        "- **修复 NiceVoice 合成报错 70001007**：上游 \\`/clone/tts\\` 接口升级为强制校验 HMAC-SHA256 签名并将 \\`x-code\\` 由 \\`110\\` 升至 \\`117\\`（附带 \\`x-timezone-offset\\`）。移除 v2.19 遗留的未签名直转分支，统一通过 \\`nvProxy\\` 签名转发 \\`/clone/tts\\` 与 \\`/clone/getItemByTaskSn\\`。\n"
        "- **音频下载双源兜底**：合成完成后若主 CDN \\`audioUrl\\` 下载失败，自动回退至上游返回的 \\`audioUrl2\\`。\n\n"
        "### v3.0.1 (2026-12-11)\n",
        "readme_changelog"
    )

    # 4. nvHeaders: add x-timezone-offset
    code = replace_exact(
        code,
        "    'x-code': NV_APP_CODE,\n    'x-ts': ts,\n",
        "    'x-code': NV_APP_CODE,\n    'x-timezone-offset': '480',\n    'x-ts': ts,\n",
        "nvHeaders_tz"
    )

    # 5. Remove v2.19 unsigned bypass in /api/nv/ handler
    old_proxy_block = """        // v2.19: TTS and getItemByTaskSn must NOT be HMAC-signed (upstream rejects signed TTS with 400)
        if (nvPath === '/clone/tts' || nvPath === '/clone/getItemByTaskSn') {
          const resp = await fetch(NV_API_BASE + nvPath, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyObj),
          });
          const text = await resp.text();
          let data;
          try { data = JSON.parse(text); } catch(e) { data = { code: resp.status, raw: text }; }
          return new Response(JSON.stringify(data), {
            status: resp.status,
            headers: { 'Content-Type': 'application/json', ...corsHeaders() },
          });
        }
        // All other NV endpoints: use HMAC-signed proxy
        return await nvProxy(nvPath, bodyObj, '');"""

    new_proxy_block = """        // v3.0.2: All NV endpoints (including /clone/tts and /clone/getItemByTaskSn) now require HMAC-SHA256 signing + x-code 117
        return await nvProxy(nvPath, bodyObj, '');"""

    code = replace_exact(code, old_proxy_block, new_proxy_block, "nv_proxy_block")

    # 6. HTML title, nav button, APP_VERSION
    code = replace_exact(code, "<title>TTS语音实验室 v3.0.1</title>", "<title>TTS语音实验室 v3.0.2</title>", "html_title")
    code = replace_exact(
        code,
        '<button class="hdr-btn" id="btnNavAbout" onclick="openSidePanel(\'about\')"><svg class="ic" aria-hidden="true"><use href="#i-info"></use></svg> v3.0.1</button>',
        '<button class="hdr-btn" id="btnNavAbout" onclick="openSidePanel(\'about\')"><svg class="ic" aria-hidden="true"><use href="#i-info"></use></svg> v3.0.2</button>',
        "nav_about_version"
    )
    code = replace_exact(code, "var APP_VERSION = '3.0.1';", "var APP_VERSION = '3.0.2';", "APP_VERSION")

    # 7. audioUrl2 fallback in nvGenerateSegment
    old_audio_dl = """        if (data2.data && data2.data.statusStr === 'success' && data2.data.audioUrl) {
          // Download audio via proxy
          var audioUrl = data2.data.audioUrl;
          var audioResp = await fetch('/api/audio-proxy?url=' + encodeURIComponent(audioUrl));
          if (!audioResp.ok) throw new Error('下载音频失败');"""

    new_audio_dl = """        if (data2.data && data2.data.statusStr === 'success' && (data2.data.audioUrl || data2.data.audioUrl2)) {
          // Download audio via proxy (with audioUrl2 fallback)
          var audioUrl = data2.data.audioUrl || data2.data.audioUrl2;
          var audioResp = await fetch('/api/audio-proxy?url=' + encodeURIComponent(audioUrl));
          if (!audioResp.ok && data2.data.audioUrl2 && audioUrl !== data2.data.audioUrl2) {
            audioResp = await fetch('/api/audio-proxy?url=' + encodeURIComponent(data2.data.audioUrl2));
          }
          if (!audioResp.ok) throw new Error('下载音频失败');"""

    code = replace_exact(code, old_audio_dl, new_audio_dl, "audio_url2_fallback")

    # Write live build (contains real NV_HMAC_KEY, stays local in /tmp)
    OUT_LIVE.write_text(code, encoding='utf-8')
    print(f"Wrote live build: {OUT_LIVE} ({len(code)} chars)")

    # Gate 1: node --check on worker ES module (rename .mjs temporarily for ES module syntax check)
    mjs_tmp = Path('/tmp/check_worker_v302.mjs')
    mjs_tmp.write_text(code, encoding='utf-8')
    res = subprocess.run(['node', '--check', str(mjs_tmp)], capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Worker JS syntax check failed:\n{res.stderr}")
    print("Gate 1 PASSED: worker ES module syntax valid")

    # Gate 2: Extract cooked HTML <script> and run node --check
    check_js = r"""
import worker from '/tmp/check_worker_v302.mjs';
const resp = await worker.fetch(new Request('https://tts2.lishuhang.com/'), {});
const html = await resp.text();
if (!html.includes('v3.0.2')) throw new Error('v3.0.2 missing in rendered HTML');
const matches = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
console.log('Inline script blocks:', matches.length);
import fs from 'fs';
matches.forEach((m, i) => fs.writeFileSync(`/tmp/cooked_script_${i}.js`, m[1]));
"""
    Path('/tmp/extract_cooked.mjs').write_text(check_js, encoding='utf-8')
    res2 = subprocess.run(['node', '/tmp/extract_cooked.mjs'], capture_output=True, text=True)
    if res2.returncode != 0:
        raise RuntimeError(f"HTML render failed:\n{res2.stderr}")
    print(res2.stdout.strip())
    for p in sorted(Path('/tmp').glob('cooked_script_*.js')):
        r = subprocess.run(['node', '--check', str(p)], capture_output=True, text=True)
        if r.returncode != 0:
            raise RuntimeError(f"Cooked script {p} syntax check failed:\n{r.stderr}")
    print("Gate 2 PASSED: cooked browser JS syntax valid")

    # Write sanitized backup to repo (redact NV_HMAC_KEY)
    sanitized = re.sub(
        r"const NV_HMAC_KEY = '[^']+';",
        "const NV_HMAC_KEY = '<REDACTED>';",
        code
    )
    if "const NV_HMAC_KEY = '<REDACTED>';" not in sanitized:
        raise RuntimeError("Sanitization failed: NV_HMAC_KEY placeholder missing!")
    OUT_BACKUP.parent.mkdir(parents=True, exist_ok=True)
    OUT_BACKUP.write_text(sanitized, encoding='utf-8')
    print(f"Wrote sanitized backup: {OUT_BACKUP} ({len(sanitized)} chars)")

if __name__ == '__main__':
    main()
