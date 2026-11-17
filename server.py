#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""外贸制单系统 本地服务
1) 静态托管本目录
2) POST /api/save-data  ->  把全部数据写入 assets/data.js（换电脑随文件夹带走）
3) POST /api/wallpaper  ->  接收前端画好的日历 PNG，设为 Windows 桌面壁纸
4) GET  /api/screen     ->  返回主屏物理分辨率（供壁纸按真实像素生成）
5) POST /api/backup     ->  把数据写成带时间戳的备份文件（默认 G:/Jason/data）
6) GET  /api/backups    ->  列出备份文件
7) POST /api/restore    ->  读取指定备份
仅用 Python 标准库，无需安装任何依赖。
"""
import base64
import json
import os
import re
import subprocess
import sys
import time
import http.server
import socketserver

ROOT = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(ROOT, "assets")

# 壁纸落盘位置：本机用户目录（不占用项目文件夹，换电脑不会带走旧壁纸）
WALL_DIR = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "PI-System")
WALL_FILE = os.path.join(WALL_DIR, "wallpaper.png")

# 自动备份目录（可在设置页改，前端会传 dir；不传则用这个默认值）
BACKUP_DIR = r"G:\Jason\data"
BACKUP_KEEP = 30


def set_wallpaper(path):
    """调用 Win32 API 设置桌面壁纸（填充方式固定为「填充」）。"""
    if os.name != "nt":
        return False, "not windows"
    try:
        import ctypes
        from ctypes import wintypes
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Control Panel\Desktop", 0, winreg.KEY_SET_VALUE) as k:
                winreg.SetValueEx(k, "WallpaperStyle", 0, winreg.REG_SZ, "10")  # 10=填充 6=适应 2=拉伸
                winreg.SetValueEx(k, "TileWallpaper", 0, winreg.REG_SZ, "0")
        except Exception:
            pass
        SPI_SETDESKWALLPAPER = 20
        SPIF_UPDATEINIFILE, SPIF_SENDCHANGE = 0x01, 0x02
        fn = ctypes.windll.user32.SystemParametersInfoW
        fn.argtypes = [wintypes.UINT, wintypes.UINT, wintypes.LPCWSTR, wintypes.UINT]
        fn.restype = wintypes.BOOL
        ok = fn(SPI_SETDESKWALLPAPER, 0, os.path.abspath(path),
                SPIF_UPDATEINIFILE | SPIF_SENDCHANGE)
        return bool(ok), "" if ok else "SystemParametersInfoW 返回 0（可能被「幻灯片放映」接管）"
    except Exception as e:
        return False, str(e)


def screen_size():
    """主屏物理分辨率（开启 DPI 感知后再取，避免缩放导致尺寸偏小）。"""
    if os.name != "nt":
        return None
    try:
        import ctypes
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)  # PROCESS_PER_MONITOR_DPI_AWARE
        except Exception:
            try:
                ctypes.windll.user32.SetProcessDPIAware()
            except Exception:
                pass
        u = ctypes.windll.user32
        return {"width": int(u.GetSystemMetrics(0)), "height": int(u.GetSystemMetrics(1))}
    except Exception:
        return None


def backup_dir_of(obj):
    d = (obj or {}).get("dir")
    d = str(d).strip().strip('"') if d else ""
    return d or BACKUP_DIR


def do_backup(data, folder, keep=BACKUP_KEEP, label=""):
    """把数据写成 pi-backup-YYYYmmdd-HHMMSS.json，并按时间保留最近 keep 份。"""
    os.makedirs(folder, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    tag = re.sub(r"[^0-9A-Za-z_-]", "", str(label or ""))[:24]
    name = "pi-backup-%s%s.json" % (stamp, ("-" + tag) if tag else "")
    path = os.path.join(folder, name)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    files = sorted([f for f in os.listdir(folder)
                    if f.startswith("pi-backup-") and f.endswith(".json")])
    removed = 0
    while len(files) > int(keep):
        old = files.pop(0)
        try:
            os.remove(os.path.join(folder, old))
            removed += 1
        except Exception:
            pass
    return {"ok": True, "file": name, "dir": folder, "kept": len(files), "removed": removed}


def list_backups(folder, limit=40):
    if not os.path.isdir(folder):
        return []
    out = []
    for name in sorted(os.listdir(folder), reverse=True):
        if not (name.startswith("pi-backup-") and name.endswith(".json")):
            continue
        p = os.path.join(folder, name)
        try:
            st = os.stat(p)
        except Exception:
            continue
        out.append({"name": name, "size": st.st_size,
                    "time": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(st.st_mtime))})
        if len(out) >= limit:
            break
    return out


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, fmt, *args):  # 静默
        pass

    # 允许「双击 index.html（file://）」的页面跨域调用本服务
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except Exception:
            pass

    def do_GET(self):
        raw = self.path.split("?")[0].rstrip("/")
        if raw.endswith("/api/screen"):
            sz = screen_size()
            if sz:
                self._json(200, {"ok": True, **sz})
            else:
                self._json(200, {"ok": False})
            return
        if raw.endswith("/api/backups"):
            from urllib.parse import urlparse, parse_qs
            q = parse_qs(urlparse(self.path).query)
            folder = (q.get("dir") or [BACKUP_DIR])[0] or BACKUP_DIR
            self._json(200, {"ok": True, "dir": folder, "files": list_backups(folder)})
            return
        super().do_GET()

    def do_POST(self):
        path = self.path.split("?")[0].rstrip("/")
        if path.endswith("/api/wallpaper"):
            try:
                n = int(self.headers.get("Content-Length") or 0)
                obj = json.loads(self.rfile.read(n).decode("utf-8"))
                png = str(obj.get("png") or "")
                m = re.match(r"^data:image/png;base64,(.+)$", png, re.S)
                if not m:
                    self._json(400, {"error": "png data 格式不正确"})
                    return
                raw = base64.b64decode(m.group(1))
                if len(raw) < 1000:
                    self._json(400, {"error": "图片过小"})
                    return
                os.makedirs(WALL_DIR, exist_ok=True)
                with open(WALL_FILE, "wb") as f:
                    f.write(raw)
                # 同时留一份在 assets/ 下，方便用户取图
                try:
                    os.makedirs(ASSETS, exist_ok=True)
                    with open(os.path.join(ASSETS, "wallpaper.png"), "wb") as f:
                        f.write(raw)
                except Exception:
                    pass
                applied = False
                err = ""
                if obj.get("apply", True):
                    applied, err = set_wallpaper(WALL_FILE)
                self._json(200, {"ok": True, "applied": applied, "error": err,
                                 "path": WALL_FILE, "bytes": len(raw)})
            except Exception as e:
                self._json(500, {"error": str(e)})
        elif path.endswith("/api/backup"):
            try:
                n = int(self.headers.get("Content-Length") or 0)
                obj = json.loads(self.rfile.read(n).decode("utf-8"))
                data = obj.get("data")
                if not isinstance(data, dict):
                    self._json(400, {"error": "data 不能为空"})
                    return
                res = do_backup(data, backup_dir_of(obj), int(obj.get("keep") or BACKUP_KEEP),
                                obj.get("label") or "")
                self._json(200, res)
            except Exception as e:
                self._json(500, {"error": str(e)})
        elif path.endswith("/api/restore"):
            try:
                n = int(self.headers.get("Content-Length") or 0)
                obj = json.loads(self.rfile.read(n).decode("utf-8"))
                folder = backup_dir_of(obj)
                name = os.path.basename(str(obj.get("name") or ""))
                if not name:
                    self._json(400, {"error": "缺少备份文件名"})
                    return
                p = os.path.join(folder, name)
                if not os.path.isfile(p):
                    self._json(404, {"error": "备份文件不存在"})
                    return
                with open(p, "r", encoding="utf-8") as f:
                    data = json.load(f)
                self._json(200, {"ok": True, "name": name, "data": data})
            except Exception as e:
                self._json(500, {"error": str(e)})
        elif path.endswith("/api/reveal"):
            try:
                n = int(self.headers.get("Content-Length") or 0)
                obj = json.loads(self.rfile.read(n).decode("utf-8")) if n else {}
                folder = backup_dir_of(obj)
                os.makedirs(folder, exist_ok=True)
                if os.name == "nt":
                    subprocess.Popen(["explorer", folder])
                self._json(200, {"ok": True, "dir": folder})
            except Exception as e:
                self._json(500, {"error": str(e)})
        elif path.endswith("/api/save-data"):
            try:
                n = int(self.headers.get("Content-Length") or 0)
                obj = json.loads(self.rfile.read(n).decode("utf-8"))
                os.makedirs(ASSETS, exist_ok=True)
                out = os.path.join(ASSETS, "data.js")
                with open(out, "w", encoding="utf-8") as f:
                    f.write("/* 数据快照：整个文件夹拷到别的电脑，打开即自动载入 */\n")
                    f.write("window.PI_SEED_DATA = " + json.dumps(obj, ensure_ascii=False) + ";\n")
                self._json(200, {"ok": True, "file": "assets/data.js"})
            except Exception as e:
                self._json(500, {"error": str(e)})
        else:
            self._json(404, {"error": "not found"})


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8899
    with Server(("127.0.0.1", port), Handler) as httpd:
        httpd.serve_forever()
