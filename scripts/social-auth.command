#!/bin/zsh
set -eu
cd "${0:A:h}/.."
umask 077
mkdir -p .automation
echo "憑證只會存入本機登入鑰匙圈。未取得授權請按 Return 略過。請勿輸入 GitHub 權杖。"
for account in youtube threads instagram captions; do
  case "$account" in
    youtube) label="YouTube Data API v3 限定金鑰" ;;
    threads) label="Threads 公開個人檔案讀取權杖" ;;
    instagram) label="Instagram 自有公開專業帳號權杖" ;;
    captions) label="YouTube 自有字幕編輯 OAuth 權杖" ;;
  esac
  read "answer?設定 $label？輸入 y 或按 Return 略過 "
  if [[ "$answer" == y ]]; then
    /usr/bin/security add-generic-password -U -a "$account" -s "com.gta-vi-intelligence-hub.social.$account" -w
    touch ".automation/keychain-$account"
    echo "已設定 $account"
  fi
done
