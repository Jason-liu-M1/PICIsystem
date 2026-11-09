#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""每日自动刷新桌面壁纸（由 Windows 计划任务调用，无需人工操作）

流程：
1) 确保本地服务（127.0.0.1:8899）在跑，没跑就后台拉起
2) 用无头 Edge/Chrome 打开 index.html?wp=auto —— 页面会自己按你保存的风格
   把当月交货日历画好、POST 给 /api/wallpaper，服务端直接设为桌面壁纸
3) 监听 %LOCALAPPDATA%\\PI-System\\wallpaper.png 变化，成功就杀掉无头浏览器

用法：python daily.py          （正常执行，写 daily.log）
      python daily.py --status （只看状态，不更新）
"""
import os
import subprocess
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = 8899
BASE = "http://127.0.0.1:%d" % PORT
WALL = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"),
                    "PI-System", "wallpaper.png")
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


def run_once():
    if not ensure_server():
        log("跳过：本地服务起不来")
        return 1
    exe = find_browser()
    if not exe:
        log("跳过：没找到 Edge / Chrome")
        return 1

    before = wall_sig()
    profile = os.path.join(os.environ.get("TEMP", ROOT), "pi-wp-headless")
    url = "%s/index.html?wp=auto" % BASE

    last_err = ""
    for mode in ("--headless=new", "--headless"):
        args = [
            exe, mode, "--disable-gpu", "--no-first-run", "--no-default-browser-check",
            "--disable-extensions", "--disable-background-networking",
            "--user-data-dir=" + profile, "--window-size=1600,1000", url,
        ]
        try:
            proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception as e:
            last_err = str(e)
            continue

        deadline = time.time() + 30
        changed = False
        while time.time() < deadline:
            time.sleep(0.5)
            if wall_sig() != before:
                changed = True
                break
            if proc.poll() is not None:
                # 浏览器先退了，再等一小会儿确认是否已写入
                time.sleep(1.0)
                changed = wall_sig() != before
                break
        try:
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
        except Exception:
            pass

        if changed:
            st = os.stat(WALL)
            log("成功：壁纸已更新（%d 字节，%s）" % (st.st_size, time.strftime("%H:%M:%S")))
            return 0
        last_err = "无头浏览器运行后壁纸文件没有变化"

    log("失败：%s" % last_err)
    return 1


def status():
    print("本地服务: %s" % ("运行中" if api_ok() else "未运行"))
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
