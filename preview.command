#!/bin/bash
# Double-click this file in Finder to preview Eetwijzer in Safari.
# It starts a tiny local web server and opens the app automatically.
# To stop it later: close the Terminal window that pops up, or press Ctrl+C in it.

cd "$(dirname "$0")"

PORT=8080

# Local network IP, so you can open the same app on your iPad (same Wi-Fi).
LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null)

print_ipad_hint() {
  echo ""
  if [ -n "$LAN_IP" ]; then
    echo "Op je iPad (zelfde wifi): open Safari en ga naar http://$LAN_IP:$PORT"
  else
    echo "Kon je netwerkadres niet automatisch vinden. Kijk in Systeeminstellingen > Wi-Fi > Details voor je IP-adres,"
    echo "en open op je iPad in Safari: http://<dat-ip-adres>:$PORT"
  fi
  echo ""
}

# If something is already running on this port (e.g. you double-clicked this
# twice), just open the browser instead of trying to start a second server.
if lsof -i ":$PORT" >/dev/null 2>&1; then
  open -a Safari "http://localhost:$PORT"
  print_ipad_hint
  exit 0
fi

(sleep 1 && open -a Safari "http://localhost:$PORT") &
echo "Eetwijzer draait nu op http://localhost:$PORT — laat dit venster open staan."
echo "Sluit dit venster (of druk Ctrl+C) om te stoppen."
print_ipad_hint
python3 -m http.server "$PORT"
