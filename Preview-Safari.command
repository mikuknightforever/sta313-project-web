#!/bin/bash
set -u
cd "$(dirname "$0")" || exit 1

preview_python=""
for candidate in python3.12 python3.13 python3.14 python3.11 python3; do
  if command -v "$candidate" >/dev/null 2>&1; then
    preview_resolved=$("$candidate" -I -c 'import encodings,os,sys; sys.exit(1) if sys.version_info < (3,9) else None; print(os.path.realpath(getattr(sys,"_base_executable",sys.executable)))' 2>/dev/null)
    if [ -n "$preview_resolved" ] && "$preview_resolved" -I -c 'import encodings,http.server' >/dev/null 2>&1; then
      preview_python="$preview_resolved"
      break
    fi
  fi
done

if [ -z "$preview_python" ]; then
  printf '\n未找到 Python 3.9 或更新版本。请安装 Python 3 后重新打开。\n'
  read -r -p "按回车关闭… "
  exit 1
fi

"$preview_python" -I preview_teddy.py
preview_status=$?
if [ "$preview_status" -ne 0 ] && [ "$preview_status" -ne 130 ]; then
  printf '\n启动没有完成，请查看上方信息。\n'
  read -r -p "按回车关闭… "
fi
exit "$preview_status"
