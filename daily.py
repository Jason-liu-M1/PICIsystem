#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""每日自动刷新桌面壁纸（由 Windows 计划任务调用，无需人工操作）

做法（不依赖本地服务，也不依赖浏览器访问 127.0.0.1）：
1) 用无头 Edge 打开 index.html?wp=auto&shot=1&w=&h= ，页面把当月交货日历
   画满整个视口
2) 浏览器用 --screenshot 直接把画面存成 PNG（纯文件读写，不走网络）
3) 把 PNG 写入 %LOCALAPPDATA%\\PI-System\\wallpaper.png，并调用 Win32 API 设为桌面壁纸

这样即使计划任务运行在受限环境里、访问不了本地端口，也照样能更新壁纸。

用法：python daily.py          （正常执行，写 daily.log）
      python daily.py --status （只看状态，不更新）
"""
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = 8899
BASE = "http://127.0.0.1:%d" % PORT
WALL_DIR = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "PI-System")
WALL = os.path.join(WALL_DIR, "wallpaper.png")
LOG = os.path.join(ROOT, "daily.log")

_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

BROWSERS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    os.path.join(os.environ.get("LOCALAPPDATA", ""), r"Google\Chrome\Application\chrome.exe"),
]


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


def api_ok(timeout=1.2):
    try:
        with _opener.open(BASE + "/api/screen", timeout=timeout) as r:
            return r.status == 200
    except Exception:
        return False


def ensure_server():
    """返回 True 表示服务可用。复用 launch.pyw 里的启动逻辑。"""
    if api_ok():
        return True
    try:
        from importlib.machinery import SourceFileLoader
        launch = SourceFileLoader("pi_launch", os.path.join(ROOT, "launch.pyw")).load_module()
        if not launch.port_busy():
            launch.start_server()
        for _ in range(40):
            if api_ok(0.6):
                return True
            time.sleep(0.3)
    except Exception as e:
        log("启动服务失败: %s" % e)
    return api_ok(2.0)


def find_browser():
    for p in BROWSERS:
        if p and os.path.exists(p):
            return p
    return None


def wall_sig():
    try:
        st = os.stat(WALL)
        return (int(st.st_mtime), st.st_size)
    except Exception:
        return (0, 0)


def screen_size():
    """主屏物理分辨率（先开 DPI 感知，避免拿到缩放后的逻辑尺寸）。"""
    try:
        import ctypes
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)
        except Exception:
            ctypes.windll.user32.SetProcessDPIAware()
        w = int(ctypes.windll.user32.GetSystemMetrics(0))
        h = int(ctypes.windll.user32.GetSystemMetrics(1))
        if w > 0 and h > 0:
            return w, h
    except Exception:
        pass
    return 1920, 1080


def apply_wallpaper(path):
    """调用 Win32 API 把 PNG 设为桌面壁纸（填充方式固定为「填充」）。"""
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


def shot_wallpaper():
    """截图方案：无头浏览器把页面渲染成 PNG，全程不访问本地端口。"""
    exe = find_browser()
    if not exe:
        return False, "没找到 Edge / Chrome"
    w, h = screen_size()
    try:
        os.makedirs(WALL_DIR, exist_ok=True)
    except Exception:
        pass
    tmp = os.path.join(WALL_DIR, "wallpaper.new.png")
    try:
        os.remove(tmp)
    except Exception:
        pass

    prof = tempfile.mkdtemp(prefix="pi-wp-")
    page = "file:///" + os.path.join(ROOT, "index.html").replace("\\", "/")
    url = "%s?wp=auto&shot=1&w=%d&h=%d" % (page, w, h)
    args = [
        exe, "--headless", "--disable-gpu", "--no-sandbox", "--no-first-run",
        "--no-default-browser-check", "--disable-extensions", "--disable-background-networking",
        "--disable-sync", "--disable-component-update", "--hide-scrollbars", "--no-proxy-server",
        "--force-device-scale-factor=1", "--high-dpi-support=1",
        "--window-size=%d,%d" % (w, h),
        "--screenshot=" + tmp,
        "--virtual-time-budget=15000",
        "--user-data-dir=" + prof,
        url,
    ]
    proc = None
    try:
        proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        last, stable = -1, 0
        deadline = time.time() + 75
        while time.time() < deadline:
            time.sleep(0.6)
            if os.path.exists(tmp):
                size = os.path.getsize(tmp)
                if size > 20000 and size == last:
                    stable += 1
                    if stable >= 2:
                        break
                else:
                    stable = 0
                last = size
            if proc.poll() is not None and os.path.exists(tmp):
                time.sleep(0.6)
                break
    except Exception as e:
        return False, "截图失败: %s" % e
    finally:
        if proc is not None:
            try:
                subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
            except Exception:
                pass
        shutil.rmtree(prof, ignore_errors=True)

    if not os.path.exists(tmp) or os.path.getsize(tmp) < 20000:
        return False, "无头浏览器没有产出图片"
    try:
        os.replace(tmp, WALL)
    except Exception as e:
        return False, "写入壁纸文件失败: %s" % e
    ok, err = apply_wallpaper(WALL)
    if not ok:
        return False, "图片已生成但未能设为壁纸: %s" % err
    return True, "%d×%d，%d 字节" % (w, h, os.path.getsize(WALL))


def http_wallpaper():
    """兜底方案：保证服务在跑，让页面自己画图并 POST 给服务端。"""
    if not ensure_server():
        return False, "本地服务起不来"
    exe = find_browser()
    if not exe:
        return False, "没找到 Edge / Chrome"

    before = wall_sig()
    profile = tempfile.mkdtemp(prefix="pi-wp-")
    url = "%s/index.html?wp=auto" % BASE
    last_err = ""
    try:
        for mode in ("--headless=new", "--headless"):
            args = [
                exe, mode, "--disable-gpu", "--no-first-run", "--no-default-browser-check",
                "--disable-extensions", "--disable-background-networking",
                "--disable-sync", "--disable-component-update", "--hide-scrollbars",
                "--no-proxy-server", "--proxy-bypass-list=<-loopback>",
                "--user-data-dir=" + profile, "--window-size=1600,1000", url,
            ]
            try:
                proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except Exception as e:
                last_err = str(e)
                continue
            deadline = time.time() + 40
            changed = False
            while time.time() < deadline:
                time.sleep(0.5)
                if wall_sig() != before:
                    changed = True
                    break
                if proc.poll() is not None:
                    time.sleep(1.0)
                    changed = wall_sig() != before
                    break
            try:
                subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
            except Exception:
                pass
            if changed:
                return True, "%d 字节" % os.path.getsize(WALL)
            last_err = "壁纸文件没有变化（%s）" % mode
    finally:
        shutil.rmtree(profile, ignore_errors=True)
    return False, last_err


def run_once():
    ok, msg = shot_wallpaper()
    if ok:
        log("成功：壁纸已更新（%s）" % msg)
        return 0
    log("截图方式未成功（%s），改用本地服务方式重试" % msg)
    ok2, msg2 = http_wallpaper()
    if ok2:
        log("成功：壁纸已更新（服务方式，%s）" % msg2)
        return 0
    log("失败：%s / %s" % (msg, msg2))
    return 1


def status():
    w, h = screen_size()
    print("屏幕分辨率: %d × %d" % (w, h))
    print("本地服务: %s" % ("运行中" if api_ok() else "未运行（截图方式不需要）"))
    print("壁纸文件: %s" % ("存在" if os.path.exists(WALL) else "不存在"))
    if os.path.exists(WALL):
        st = os.stat(WALL)
        print("  更新于 %s，%d 字节" % (time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(st.st_mtime)),
                                    st.st_size))
    print("浏览器: %s" % (find_browser() or "未找到"))
    return 0


if __name__ == "__main__":
    if "--status" in sys.argv:
        sys.exit(status())
    sys.exit(run_once())
