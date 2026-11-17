#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""外贸制单系统 启动器
1) 检查本地服务（127.0.0.1:8899）是否在跑，没跑就后台拉起 server.py
2) 打开系统页面
   - 默认用 index.html（file://）：数据就在本机浏览器里，壁纸通过本地服务设置
   - 带参数 http：用 http://127.0.0.1:8899 打开（可用「导出自动落盘」）
后台无窗口运行，出错会弹 Windows 提示框，不会静默失败。
"""
import os
import socket
import subprocess
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = 8899
BASE = "http://127.0.0.1:%d" % PORT

_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def api_ok(timeout=1.2):
    """本地服务活着且是我们的 server.py 才算 OK。"""
    try:
        with _opener.open(BASE + "/api/screen", timeout=timeout) as r:
            return r.status == 200
    except Exception:
        return False


def port_busy(timeout=0.3):
    s = socket.socket()
    s.settimeout(timeout)
    try:
        s.connect(("127.0.0.1", PORT))
        return True
    except Exception:
        return False
    finally:
        try:
            s.close()
        except Exception:
            pass


def python_exe():
    exe = sys.executable or ""
    if exe.lower().endswith("python.exe"):
        cand = exe[:-10] + "pythonw.exe"
        if os.path.exists(cand):
            return cand
    return exe


def start_server():
    flags = 0
    if os.name == "nt":
        flags = getattr(subprocess, "DETACHED_PROCESS", 0x00000008) | \
                getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
    subprocess.Popen(
        [python_exe(), os.path.join(ROOT, "server.py"), str(PORT)],
        cwd=ROOT, creationflags=flags, close_fds=True,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


def msgbox(text, title="外贸制单系统"):
    if os.name != "nt":
        print(text)
        return
    try:
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, text, title, 0x00000040)
    except Exception:
        print(text)


def repair_daily_task():
    """每天最多一次：若计划任务里的 Python 路径变了（例如 WorkBuddy 升级了自带 Python），
    自动把任务动作修正到当前解释器，避免「每日自动更新壁纸」悄悄失效。"""
    try:
        flag_dir = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "PI-System")
        os.makedirs(flag_dir, exist_ok=True)
        flag = os.path.join(flag_dir, "task-check.txt")
        today = time.strftime("%Y-%m-%d")
        try:
            with open(flag, encoding="utf-8") as f:
                if f.read().strip() == today:
                    return
        except Exception:
            pass
        with open(flag, "w", encoding="utf-8") as f:
            f.write(today)

        exe = python_exe()
        daily = os.path.join(ROOT, "daily.py")
        if not exe or not os.path.exists(daily):
            return
        ps = (
            "$t = Get-ScheduledTask -TaskName 'PI-Wallpaper-Daily' -ErrorAction SilentlyContinue; "
            "if ($t -and $t.Actions[0].Execute -ne '" + exe + "') { "
            "$a = New-ScheduledTaskAction -Execute '" + exe + "' -Argument '\"" + daily + "\"' "
            "-WorkingDirectory '" + ROOT + "'; "
            "Set-ScheduledTask -TaskName 'PI-Wallpaper-Daily' -Action $a | Out-Null }"
        )
        flags = getattr(subprocess, "DETACHED_PROCESS", 0x00000008) | \
                getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
        subprocess.Popen(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps],
            creationflags=flags, close_fds=True,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
    except Exception:
        pass


def open_page(use_http):
    if use_http:
        url = BASE + "/index.html"
    else:
        url = "file:///" + os.path.join(ROOT, "index.html").replace("\\", "/")
    try:
        os.startfile(url)
    except Exception:
        import webbrowser
        webbrowser.open(url)


def main():
    use_http = any(a.lower().lstrip("-/") in ("http", "web") for a in sys.argv[1:])

    if not api_ok():
        if port_busy():
            msgbox("端口 %d 被其它程序占用，壁纸功能用不了。\n\n"
                   "关掉占用该端口的程序后再试，或重启电脑后重新双击入口。" % PORT)
        else:
            start_server()
        deadline = time.time() + 12
        while time.time() < deadline:
            if api_ok(0.6):
                break
            time.sleep(0.3)

    if not api_ok(2.0):
        msgbox("本地服务没有启动成功，壁纸功能暂时不可用。\n\n"
               "页面仍然可以正常制单，壁纸会改为下载图片。\n"
               "如果反复出现，请确认本目录下有 server.py。")
    repair_daily_task()
    if os.environ.get("PI_NO_OPEN") == "1":
        return
    open_page(use_http)


if __name__ == "__main__":
    main()
