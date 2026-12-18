#!/usr/bin/env bash
# Install Google Chrome + libraries required for Puppeteer PDF generation on Ubuntu/Debian.
# Run on your server as root or with sudo:
#   sudo bash scripts/install-puppeteer-deps.sh

set -euo pipefail

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "Run with sudo: sudo bash scripts/install-puppeteer-deps.sh"
  exit 1
fi

echo "==> Updating package index..."
apt-get update

echo "==> Installing Chromium/Puppeteer system libraries..."
apt-get install -y --no-install-recommends \
  ca-certificates \
  curl \
  fonts-liberation \
  libasound2t64 \
  libatk-bridge2.0-0t64 \
  libatk1.0-0t64 \
  libc6 \
  libcairo2 \
  libcups2t64 \
  libdbus-1-3 \
  libdrm2 \
  libexpat1 \
  libfontconfig1 \
  libgbm1 \
  libglib2.0-0t64 \
  libgtk-3-0t64 \
  libnspr4 \
  libnss3 \
  libpango-1.0-0 \
  libpangocairo-1.0-0 \
  libstdc++6 \
  libx11-6 \
  libx11-xcb1 \
  libxcb1 \
  libxcomposite1 \
  libxcursor1 \
  libxdamage1 \
  libxext6 \
  libxfixes3 \
  libxi6 \
  libxrandr2 \
  libxrender1 \
  libxss1 \
  libxtst6 \
  wget \
  xdg-utils \
  2>/dev/null || apt-get install -y --no-install-recommends \
  ca-certificates \
  curl \
  fonts-liberation \
  libasound2 \
  libatk-bridge2.0-0 \
  libatk1.0-0 \
  libc6 \
  libcairo2 \
  libcups2 \
  libdbus-1-3 \
  libdrm2 \
  libexpat1 \
  libfontconfig1 \
  libgbm1 \
  libglib2.0-0 \
  libgtk-3-0 \
  libnspr4 \
  libnss3 \
  libpango-1.0-0 \
  libpangocairo-1.0-0 \
  libstdc++6 \
  libx11-6 \
  libx11-xcb1 \
  libxcb1 \
  libxcomposite1 \
  libxcursor1 \
  libxdamage1 \
  libxext6 \
  libxfixes3 \
  libxi6 \
  libxrandr2 \
  libxrender1 \
  libxss1 \
  libxtst6 \
  wget \
  xdg-utils

if ! command -v google-chrome-stable &>/dev/null && ! command -v google-chrome &>/dev/null; then
  echo "==> Installing Google Chrome..."
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /etc/apt/keyrings/google-chrome.gpg
  echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] http://dl.google.com/linux/chrome/deb/ stable main" \
    > /etc/apt/sources.list.d/google-chrome.list
  apt-get update
  apt-get install -y google-chrome-stable
fi

CHROME_PATH="$(command -v google-chrome-stable || command -v google-chrome || true)"
if [[ -z "${CHROME_PATH}" ]]; then
  echo "ERROR: Chrome not found after install."
  exit 1
fi

echo ""
echo "==> Done. Chrome: ${CHROME_PATH}"
echo ""
echo "Optional — add to your app .env or systemd service:"
echo "  PUPPETEER_EXECUTABLE_PATH=${CHROME_PATH}"
echo ""
echo "Verify (as the user that runs Node, e.g. www-data):"
echo "  ${CHROME_PATH} --version"
echo "  ${CHROME_PATH} --headless --disable-gpu --no-sandbox --dump-dom about:blank | head -1"
echo ""
echo "Then restart your API: pm2 restart all   # or systemctl restart your-service"
