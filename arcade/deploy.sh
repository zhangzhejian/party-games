#!/bin/bash
# 把平台和所有带 game.json 的游戏装到一台常开的 Mac 上，登录桌面后自动运行，停了自动拉起。
#
#   ./deploy.sh 用户名@主机名[:文件夹]   第一次要写清装到哪里，不写文件夹就是 ~/games
#   ./deploy.sh                          以后更新直接运行，只重启有改动的游戏
#   ./deploy.sh --force                  有人在玩也照样更新，会打断他们
set -euo pipefail
cd "$(dirname "$0")/.."

force= target=
for a in "$@"; do if [ "$a" = --force ]; then force=1; else target=$a; fi; done
target=${target:-$(cat arcade/data/target 2>/dev/null || true)}
if [ -z "$target" ]; then echo "第一次部署要写清装到哪里：./deploy.sh 用户名@主机名"; exit 1; fi
host=${target%%:*} dir=games
if [[ $target == *:* ]]; then dir=${target#*:}; fi

send() { rsync -aO --delete --exclude node_modules --exclude /data --exclude /test --exclude /tools --exclude '*.md' --exclude /deploy.sh --exclude '.*' "${@:2}" "$1/" "$host:$dir/$1/"; }

ssh "$host" "mkdir -p '$dir'"
changed=()
for meta in arcade/package.json */game.json; do
  id=${meta%%/*}
  if [ -n "$(send "$id" --dry-run --itemize-changes)" ]; then changed+=("$id"); fi
done

# 更新会清空房间，先看有没有人在玩。平台自己变了，所有游戏都要重启
live=$(ssh "$host" "curl -s -m 5 http://localhost/api/games" || true)
for id in ${changed[@]+"${changed[@]}"}; do
  if [ "$id" = arcade ]; then who='[^"]*'; else who=$id; fi
  if [ -z "$force" ] && grep -qE "\"$who\":\{[^}]*\"online\":[1-9]" <<<"$live"; then
    echo "$id 有改动，但现在有人在玩，先不更新。等他们玩完再来，或者加 --force 直接打断。"; exit 1
  fi
done

for id in ${changed[@]+"${changed[@]}"}; do echo "更新 $id"; send "$id"; done

ssh "$host" bash -s -- "$dir" ${changed[@]+"${changed[@]}"} <<'REMOTE'
set -euo pipefail
cd "$1"; shift
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
command -v node >/dev/null || { echo "这台机器上没有找到 node"; exit 1; }

for id in "$@"; do (
  cd "$id"
  if ! cmp -s package-lock.json node_modules/.deployed; then
    npm ci --omit=dev --no-audit --no-fund --loglevel=error </dev/null
    cp package-lock.json node_modules/.deployed
  fi
); done

label=local.arcade me=gui/$(id -u) log=$HOME/Library/Logs/arcade.log
plist=$HOME/Library/LaunchAgents/$label.plist
wanted=$(cat <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array><string>/usr/bin/env</string><string>node</string><string>server/index.js</string></array>
  <key>WorkingDirectory</key><string>$PWD/arcade</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$PATH</string><key>PORT</key><string>80</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>$log</string>
  <key>StandardErrorPath</key><string>$log</string>
</dict></plist>
PLIST
)
if [ "$wanted" != "$(cat "$plist" 2>/dev/null)" ] || ! launchctl print "$me/$label" >/dev/null 2>&1; then
  launchctl bootout "$me/$label" 2>/dev/null && sleep 2 || true
  mkdir -p "$(dirname "$plist")"
  echo "$wanted" > "$plist"
  launchctl bootstrap "$me" "$plist"
elif [[ " $* " == *" arcade "* ]]; then
  launchctl kickstart -k "$me/$label"
elif [ $# -gt 0 ]; then
  launchctl kill HUP "$me/$label" # 平台没变，只重启有改动的游戏
fi

sleep 1
total=$(ls -d */game.json | wc -l)
for _ in $(seq 40); do
  now=$(curl -s -m 2 http://localhost/api/games || true)
  if [ "$(grep -o '"up":true' <<<"$now" | wc -l)" -eq "$total" ]; then echo "$((total)) 款游戏都在运行"; exit 0; fi
  sleep 0.5
done
echo "有游戏没起来：$now"; tail -20 "$log"; exit 1
REMOTE

mkdir -p arcade/data
echo "$target" > arcade/data/target
echo "打开 http://$(tr '[:upper:]' '[:lower:]' <<<"${host#*@}")"
