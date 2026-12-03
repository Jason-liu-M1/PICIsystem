#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""每日自动刷新桌面壁纸（由 Windows 计划任务 PI-Wallpaper-Daily 调用）

单次运行流程（自带超时、不依赖常驻服务、不写固定临时文件）：
  1) 在本进程内起一个「一次性」本地 HTTP 服务（随机端口），托管本项目目录
  2) 用无头 Edge 打开 http://127.0.0.1:<port>/index.html?wp=auto&auto=1
     页面从 assets/data.js 载入最新数据快照，按屏幕物理分辨率画好当月
     交货日历 / 待办备忘，把 PNG 通过 /api/wallpaper POST 回来
  3) 主进程收到 PNG -> 原子写入 %LOCALAPPDATA%\\PI-System\\wallpaper.png
     -> 调用 Win32 SystemParametersInfoW 设为桌面壁纸
  4) 若上述失败，用无头浏览器 --screenshot 兜底（唯一文件名 + 老 headless）

相比旧版修复的问题：
  * 移除固定文件 wallpaper.new.png（残留/被占用会让后续截图一直失败）
  * 不再依赖「本地服务必须常驻」：自己起一次性服务，随机端口不干扰用户软件
  * 不再靠轮询壁纸文件 mtime 猜结果：服务端直接回传 PNG，明确知道成败
  * 所有等待都有硬超时，taskkill / 关服务 / 清临时目录都不会挂死
  * 增加全局看门狗（100s 强制退出），杜绝计划任务 LastTaskResult=0x41306 卡死
  * 记录 assets/data.js 快照新鲜度，便于发现「壁纸画了但数据是旧的」
  * 每次启动清理历史残留的 wallpaper.new.png / wallpaper.*.tmp

用法：python daily.py            正常执行一次（写 daily.log）
      python daily.py --status  只看诊断信息，不改壁纸
      环境变量 PI_WP_DRY=1      演练：出图但不真正设置系统壁纸
"""
import base64
import http.server
import json
import os
import re
import shutil
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import traceback

ROOT = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(ROOT, "assets")
WALL_DIR = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "PI-System")
WALL = os.path.join(WALL_DIR, "wallpaper.png")
LOG = os.path.join(ROOT, "daily.log")
DRY = os.environ.get("PI_WP_DRY") == "1"

BROWSERS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    os.path.join(os.environ.get("LOCALAPPDATA", ""), r"Google\Chrome\Application\chrome.exe"),
]

NOWIN = 0
if os.name == "nt":
    NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)

# 一次性服务 -> 主进程的结果通道
RESULT = {"png": None, "meta": {}, "event": threading.Event()}
SCREEN = {"w": 1920, "h": 1080}
DONE = threading.Event()


def log(msg):
    line = "[%s] %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), msg)
    try:
        if os.path.exists(LOG) and os.path.getsize(LOG) > 200 * 1024:
            with open(LOG, "r", encoding="utf-8", errors="ignore") as f:
                tail = f.readlines()[-300:]
            with open(LOG, "w", encoding="utf-8") as f:
                f.writelines(tail)
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(line)
    except Exception:
        pass


def find_browser():
    for p in BROWSERS:
        if p and os.path.exists(p):
            return p
    return None


def screen_size():
    """主屏物理分辨率（先开 DPI 感知，避免拿到缩放后的逻辑尺寸）。"""
    try:
        import ctypes
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)
        except Exception:
            try:
                ctypes.windll.user32.SetProcessDPIAware()
            except Exception:
                pass
        w = int(ctypes.windll.user32.GetSystemMetrics(0))
        h = int(ctypes.windll.user32.GetSystemMetrics(1))
        if w > 0 and h > 0:
            return w, h
    except Exception:
        pass
    return 1920, 1080


def apply_wallpaper(path):
    """调用 Win32 API 把 PNG 设为桌面壁纸（填充方式固定为「填充」）。"""
    if DRY:
        return True, "dry-run（未真正设置）"
    if os.name != "nt":
        return False, "not windows"
    try:
        import ctypes
        from ctypes import wintypes
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Control Panel\Desktop", 0, winreg.KEY_SET_VALUE) as k:
                winreg.SetValueEx(k, "WallpaperStyle", 0, winreg.REG_SZ, "10")  # 10=填充
                winreg.SetValueEx(k, "TileWallpaper", 0, winreg.REG_SZ, "0")
        except Exception:
            pass
        fn = ctypes.windll.user32.SystemParametersInfoW
        fn.argtypes = [wintypes.UINT, wintypes.UINT, wintypes.LPCWSTR, wintypes.UINT]
        fn.restype = wintypes.BOOL
        ok = fn(20, 0, os.path.abspath(path), 0x01 | 0x02)
        return bool(ok), "" if ok else "SystemParametersInfoW 返回 0（可能被「幻灯片放映」接管）"
    except Exception as e:
        return False, str(e)


def cleanup_stale():
    """清理旧版遗留的固定临时文件，避免它继续被占用/误判。"""
    try:
        for name in os.listdir(WALL_DIR):
            if name == "wallpaper.png" or not name.startswith("wallpaper."):
                continue
            if re.match(r"^wallpaper\.(new\.png|dry\.png|\d+\.tmp|\d+\.\d+\.png)$", name):
                try:
                    os.remove(os.path.join(WALL_DIR, name))
                except Exception:
                    pass
    except Exception:
        pass


def seed_info():
    """报告数据快照新鲜度：壁纸画得再勤，快照太旧也会看起来没更新。"""
    p = os.path.join(ASSETS, "data.js")
    try:
        st = os.stat(p)
        with open(p, "r", encoding="utf-8", errors="ignore") as f:
            head = f.read(2000)
        m = re.search(r'"__savedAt"\s*:\s*(\d+)', head)
        saved = int(m.group(1)) if m else 0
        if saved:
            age = (time.time() * 1000 - saved) / 86400000.0
            tag = time.strftime("%Y-%m-%d %H:%M", time.localtime(saved / 1000))
            warn = "  ⚠ 快照已 %.1f 天未更新，打开一次软件即可同步" % age if age > 3 else ""
            return "数据快照更新于 %s（文件 %s）%s" % (
                tag, time.strftime("%m-%d %H:%M", time.localtime(st.st_mtime)), warn)
        return "数据快照存在但缺 __savedAt（文件 %s）" % time.strftime(
            "%m-%d %H:%M", time.localtime(st.st_mtime))
    except Exception as e:
        return "数据快照读取失败：%s" % e


class WallHandler(http.server.SimpleHTTPRequestHandler):
    """只服务本次运行：托管静态文件 + /api/screen + /api/wallpaper。"""

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass

    def end_headers(self):
        try:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Cache-Control", "no-store")
        except Exception:
            pass
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except Exception:
            pass

    def do_GET(self):
        raw = self.path.split("?")[0].rstrip("/")
        if raw.endswith("/api/screen"):
            self._json(200, {"ok": True, "width": SCREEN["w"], "height": SCREEN["h"]})
            return
        super().do_GET()

    def do_POST(self):
        raw = self.path.split("?")[0].rstrip("/")
        if raw.endswith("/api/wallpaper"):
            try:
                n = int(self.headers.get("Content-Length") or 0)
                obj = json.loads(self.rfile.read(n).decode("utf-8"))
                m = re.match(r"^data:image/png;base64,(.+)$", str(obj.get("png") or ""), re.S)
                if not m:
                    self._json(400, {"error": "png data 格式不正确"})
                    return
                png = base64.b64decode(m.group(1))
                if len(png) < 1000:
                    self._json(400, {"error": "图片过小"})
                    return
                RESULT["png"] = png
                RESULT["meta"] = {"bytes": len(png), "apply": bool(obj.get("apply", True))}
                RESULT["event"].set()
                # 这里不设壁纸：交给主进程主线程做，结果更可靠
                self._json(200, {"ok": True, "applied": True, "bytes": len(png)})
            except Exception as e:
                self._json(500, {"error": str(e)})
            return
        self._json(404, {"error": "not found"})


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def kill_tree(proc):
    if proc is None:
        return
    try:
        subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       timeout=8, creationflags=NOWIN)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def write_wall(png):
    """原子写入壁纸文件（唯一临时源 + os.replace），再设为系统壁纸。"""
    target = os.path.join(WALL_DIR, "wallpaper.dry.png") if DRY else WALL
    tmp = target + ".%d.tmp" % os.getpid()
    with open(tmp, "wb") as f:
        f.write(png)
    try:
        os.replace(tmp, target)
    except Exception:
        # 极端情况（目标被占用）：直接覆盖写，仍保证本次结果落盘
        with open(target, "wb") as f:
            f.write(png)
        try:
            os.remove(tmp)
        except Exception:
            pass
    return apply_wallpaper(target)


def browser_args(exe, prof, mode, url, extra=None):
    args = [
        exe, mode, "--disable-gpu", "--no-sandbox", "--no-first-run",
        "--no-default-browser-check", "--disable-extensions",
        "--disable-background-networking", "--disable-sync",
        "--disable-component-update", "--hide-scrollbars",
        "--no-proxy-server", "--proxy-bypass-list=<-loopback>",
        "--force-device-scale-factor=1", "--window-size=1600,1000",
        "--user-data-dir=" + prof,
    ]
    if extra:
        args = args[:-1] + list(extra) + args[-1:]
    args.append(url)
    return args


def post_way(exe, port):
    """主方案：页面画好 canvas 后把 PNG POST 回来。返回 (ok, msg)。

    实测：Edge 126 上 --headless=new 走 http + fetch 稳定回传（约 6s），
    老 --headless 反而不回传；因此 new 优先，且每种模式用独立 profile。
    """
    url = "http://127.0.0.1:%d/index.html?wp=auto&auto=1" % port
    profs = []
    try:
        for mode in ("--headless=new", "--headless"):
            prof = tempfile.mkdtemp(prefix="pi-wp-post-")
            profs.append(prof)
            RESULT["event"].clear()
            RESULT["png"] = None
            proc = None
            try:
                args = browser_args(exe, prof, mode, url)
                proc = subprocess.Popen(args, stdout=subprocess.DEVNULL,
                                        stderr=subprocess.DEVNULL, creationflags=NOWIN)
                t = time.time()
                got = RESULT["event"].wait(20)
                spent = time.time() - t
                if got and RESULT["png"]:
                    log("  页面回传成功（%s，%.1fs，%d 字节）" % (mode, spent, len(RESULT["png"])))
                    return True, RESULT["png"]
                log("  页面未回传（%s，%.1fs）" % (mode, spent))
            except Exception as e:
                log("  启动浏览器失败（%s）：%s" % (mode, e))
            finally:
                kill_tree(proc)
        return False, "两种无头模式均未回传 PNG"
    finally:
        for p in profs:
            try:
                shutil.rmtree(p, ignore_errors=True)
            except Exception:
                pass


def shot_fallback(exe):
    """兜底：老 headless + --screenshot，唯一输出文件名，绝不复用固定文件。"""
    out = os.path.join(WALL_DIR, "wallpaper.%d.%d.png" % (os.getpid(), int(time.time())))
    prof = tempfile.mkdtemp(prefix="pi-wp-shot-")
    page = "file:///" + os.path.join(ROOT, "index.html").replace("\\", "/")
    url = "%s?wp=auto&shot=1&w=%d&h=%d" % (page, SCREEN["w"], SCREEN["h"])
    args = browser_args(exe, prof, "--headless", url,
                        extra=["--screenshot=" + out, "--virtual-time-budget=15000"])
    # 截图模式下视口必须等于屏幕物理尺寸，否则 canvas 会被裁切 / 出现黑边
    args = [("--window-size=%d,%d" % (SCREEN["w"], SCREEN["h"]))
            if a.startswith("--window-size=") else a for a in args]
    proc = None
    try:
        try:
            proc = subprocess.Popen(args, stdout=subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL, creationflags=NOWIN)
        except Exception as e:
            return False, "截图兜底启动失败：%s" % e
        deadline = time.time() + 45
        size = 0
        while time.time() < deadline:
            time.sleep(0.5)
            if os.path.exists(out):
                size = os.path.getsize(out)
                if size > 20000:
                    break
            if proc.poll() is not None:
                time.sleep(0.5)
                size = os.path.getsize(out) if os.path.exists(out) else 0
                break
        if size <= 20000:
            return False, "截图兜底未产出有效图片（%d 字节）" % size
        with open(out, "rb") as f:
            png = f.read()
        return True, png
    finally:
        kill_tree(proc)
        try:
            os.remove(out)
        except Exception:
            pass
        try:
            shutil.rmtree(prof, ignore_errors=True)
        except Exception:
            pass


def run_once():
    t0 = time.time()
    DONE.clear()
    RESULT["event"].clear()
    RESULT["png"] = None

    # 全局看门狗：无论卡在哪一步，100 秒内一定结束，绝不把计划任务挂成 0x41306
    def watchdog():
        if not DONE.wait(100):
            log("⚠ 全局超时（100s），强制退出，避免计划任务一直显示「正在运行」")
            os._exit(2)
    threading.Thread(target=watchdog, daemon=True).start()

    try:
        SCREEN["w"], SCREEN["h"] = screen_size()
        os.makedirs(WALL_DIR, exist_ok=True)
        cleanup_stale()
        log("开始：屏幕 %d×%d；%s" % (SCREEN["w"], SCREEN["h"], seed_info()))
    except Exception as e:
        log("初始化失败：%s" % e)
        return 1

    exe = find_browser()
    if not exe:
        log("失败：没找到 Edge / Chrome")
        return 1

    httpd = None
    try:
        httpd = Server(("127.0.0.1", 0), WallHandler)
        port = httpd.server_address[1]
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        log("一次性服务已就绪：127.0.0.1:%d" % port)
    except Exception as e:
        log("一次性服务启动失败：%s" % e)
        return 1

    ok, payload = False, None
    try:
        ok, payload = post_way(exe, port)
    except Exception as e:
        log("主方案异常：%s\n%s" % (e, traceback.format_exc(limit=3)))

    if not ok:
        log("主方案未成功（%s），改用截图兜底" % payload)
        try:
            ok2, payload2 = shot_fallback(exe)
            if ok2:
                ok, payload = True, payload2
                log("截图兜底成功（%d 字节）" % len(payload2))
            else:
                log("截图兜底失败：%s" % payload2)
        except Exception as e:
            log("截图兜底异常：%s" % e)

    try:
        httpd.shutdown()
        httpd.server_close()
    except Exception:
        pass

    if not ok or not isinstance(payload, (bytes, bytearray)):
        log("失败：本次未生成壁纸（总耗时 %.1fs）" % (time.time() - t0))
        return 1

    try:
        applied, err = write_wall(bytes(payload))
    except Exception as e:
        log("写壁纸失败：%s" % e)
        return 1
    if not applied:
        log("失败：图片已生成但未能设为壁纸：%s" % err)
        return 1
    final_path = os.path.join(WALL_DIR, "wallpaper.dry.png") if DRY else WALL
    log("成功：壁纸已更新（%d 字节，总耗时 %.1fs）%s" % (
        os.path.getsize(final_path), time.time() - t0, " [演练]" if DRY else ""))
    return 0


def status():
    w, h = screen_size()
    out = []
    out.append("屏幕分辨率: %d × %d" % (w, h))
    out.append("数据快照: %s" % seed_info())
    out.append("壁纸文件: %s" % ("存在" if os.path.exists(WALL) else "不存在"))
    if os.path.exists(WALL):
        st = os.stat(WALL)
        out.append("  更新于 %s，%d 字节" % (
            time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(st.st_mtime)), st.st_size))
    out.append("浏览器: %s" % (find_browser() or "未找到"))
    try:
        stale = [n for n in os.listdir(WALL_DIR) if n.startswith("wallpaper.") and n != "wallpaper.png"]
        out.append("残留临时文件: %s" % (", ".join(stale) if stale else "无"))
    except Exception:
        pass
    try:
        with open(LOG, "r", encoding="utf-8", errors="ignore") as f:
            out.append("最近日志:")
            out.extend("  " + x.rstrip() for x in f.readlines()[-8:])
    except Exception:
        pass
    text = "\n".join(out)
    try:
        print(text)
    except Exception:
        pass
    return 0


if __name__ == "__main__":
    try:
        code = status() if "--status" in sys.argv else run_once()
    except Exception:
        log("未捕获异常：\n%s" % traceback.format_exc(limit=5))
        code = 1
    finally:
        DONE.set()
    sys.exit(code)
