#!/usr/bin/env python3
"""
End-to-end real task verification against https://tts2.lishuhang.com (v3.0.2).
Uses uploaded reference voice (视频组-娱乐八卦.mp3) and real text from user prompt.
"""
import base64
import json
import subprocess
import time
import urllib.parse
import urllib.request
from pathlib import Path

BASE = "https://tts2.lishuhang.com"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
import sys
REF_AUDIO = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("视频组-娱乐八卦.mp3")

SEGMENTS = [
    "靠拍明星路透赚七位数，买宝马开公司的顶流代拍，改行去泰山陪爬，直到上了热搜却还是一单都没接到。",
    "近日，拍过山河令路透的头部代拍宁采臣，改名做起泰山陪爬，白天699夜间799，包拍大片，给情绪价值。可热度虽然爆了，实际订单却是0，没几天他又干回老本行。",
]

def post_json(path: str, payload: dict, timeout: int = 30) -> dict:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        BASE + path,
        data=data,
        headers={"Content-Type": "application/json", "User-Agent": UA},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))

def get_bytes(path: str, timeout: int = 30) -> bytes:
    req = urllib.request.Request(BASE + path, headers={"User-Agent": UA}, method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()

def main():
    assert REF_AUDIO.exists(), f"Missing ref audio: {REF_AUDIO}"
    raw = REF_AUDIO.read_bytes()
    print(f"[1] Ref audio: {REF_AUDIO.name} ({len(raw)} bytes)")

    # Step 1: getUploadUrl
    r1 = post_json("/api/nv/getUploadUrl", {"fileType": "mp3"})
    print("[2] getUploadUrl:", json.dumps(r1, ensure_ascii=False)[:220])
    assert r1.get("code") == 200 and r1.get("data", {}).get("uploadUrl"), f"getUploadUrl failed: {r1}"
    ref_id = r1["data"]["referenceId"]
    upload_url = r1["data"]["uploadUrl"]
    file_path = r1["data"]["filePath"]
    storage_type = r1["data"].get("storageType", "r2")

    # Step 2: upload via /api/nv-upload
    r2 = post_json("/api/nv-upload", {
        "uploadUrl": upload_url,
        "audioBase64": base64.b64encode(raw).decode("ascii"),
        "contentType": "audio/mpeg",
    }, timeout=60)
    print("[3] nv-upload:", r2)
    assert r2.get("ok") is True, f"upload failed: {r2}"

    # Step 3: saveRefAudio2
    r3 = post_json("/api/nv/saveRefAudio2", {
        "audioPath": file_path,
        "referenceId": ref_id,
        "referenceName": REF_AUDIO.name,
        "text": "",
        "fileSize": len(raw),
        "audioDuration": 16,
    })
    print("[4] saveRefAudio2:", r3)
    assert r3.get("code") == 200, f"saveRefAudio2 failed: {r3}"

    # Step 4: poll getSyncRefStatus
    for i in range(1, 20):
        time.sleep(2)
        r4 = post_json("/api/nv/getSyncRefStatus", {"referenceId": ref_id})
        print(f"[5] getSyncRefStatus[{i}]:", r4)
        if r4.get("code") == 200 and r4.get("data", {}).get("error") == 0:
            break
    else:
        raise RuntimeError("getSyncRefStatus timeout")

    # Step 5: synthesize 2 real segments via tts2.lishuhang.com/api/nv/tts
    for idx, seg in enumerate(SEGMENTS, 1):
        if idx > 1:
            print("    waiting 17s for NiceVoice rate-limit cooldown...")
            time.sleep(17)
        r_tts = post_json("/api/nv/tts", {"text": seg, "referenceId": ref_id})
        print(f"[6.{idx}] /api/nv/tts (len={len(seg)}):", r_tts)
        assert r_tts.get("code") == 200 and r_tts.get("data", {}).get("taskSn"), f"TTS submit failed: {r_tts}"
        task_sn = r_tts["data"]["taskSn"]

        audio_url = None
        for p in range(1, 30):
            time.sleep(2)
            r_poll = post_json("/api/nv/getItemByTaskSn", {"taskSn": task_sn})
            status_str = (r_poll.get("data") or {}).get("statusStr")
            if p == 1 or p % 5 == 0 or status_str in ("success", "failed"):
                print(f"[7.{idx}] poll[{p}]: status={status_str} data={str(r_poll)[:200]}")
            if status_str == "success":
                audio_url = r_poll["data"].get("audioUrl") or r_poll["data"].get("audioUrl2")
                break
            if status_str == "failed":
                raise RuntimeError(f"TTS task failed: {r_poll}")
        assert audio_url, "TTS polling timed out"

        mp3_bytes = get_bytes("/api/audio-proxy?url=" + urllib.parse.quote(audio_url, safe=""))
        out_path = Path(f"/tmp/tts2_e2e_seg{idx}.mp3")
        out_path.write_bytes(mp3_bytes)
        # Check duration via ffprobe if available
        dur = "unknown"
        try:
            res = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(out_path)],
                capture_output=True, text=True, timeout=10
            )
            if res.returncode == 0 and res.stdout.strip():
                dur = f"{float(res.stdout.strip()):.2f}s"
        except Exception:
            pass
        print(f"[8.{idx}] Downloaded {out_path.name}: {len(mp3_bytes)} bytes, duration={dur}")
        assert len(mp3_bytes) > 5000, f"Audio too small: {len(mp3_bytes)}"

    print("\nALL E2E VERIFICATION CHECKS PASSED ON https://tts2.lishuhang.com (v3.0.2)!")

if __name__ == "__main__":
    main()
