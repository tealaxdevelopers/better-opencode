#!/usr/bin/env bash
# Better OpenCode — cross-platform setup wizard (macOS / Linux)
# Mirrors setup.bat; both call the shared scripts/build-config.mjs engine.
# Compatible with bash 3.2+ (macOS default) and modern Linux bash.
set -euo pipefail

OC_SOURCE="$(cd "$(dirname "$0")/source" && pwd)"
GREEN='\033[0;32m'; RED='\033[0;31m'; NC='\033[0m'
ok() { printf "        %sOK%s\n" "$GREEN" "$NC"; }
fail() { printf "        %sFAILED%s — %s\n" "$RED" "$NC" "$1"; exit 1; }

echo
echo "  ============================================"
echo "     OpenCode Setup Wizard"
echo "     ~ Fully automated configuration ~"
echo "  ============================================"
echo

# ---- OS detection ----
UNAME="$(uname -s)"
case "$UNAME" in
  Darwin*) OS="macos" ;;
  Linux*)  OS="linux" ;;
  *) echo "Unsupported OS: $UNAME"; exit 1 ;;
esac

# ---- Canonical Config Directory (both macOS and Linux use ~/.config/opencode) ----
TARGET_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"

# ---- RC file: only export helper + OPENCODE_LOCAL_SETUP_DIR ----
# Credentials go to .env.local (mode 0600), never to shell RC files.
LOCAL_SETUP_DIR="$TARGET_DIR/local-setup"
mkdir -p "$LOCAL_SETUP_DIR" 2>/dev/null || true
ENV_LOCAL="$LOCAL_SETUP_DIR/.env.local"
# shell rc for env persistence (handles bash, zsh, and fallback)
RC_FILE=""
case "${SHELL:-/bin/bash}" in
  *zsh)   RC_FILE="$HOME/.zshrc" ;;
  *bash)  RC_FILE="$HOME/.bashrc" ;;
  *)      RC_FILE="$HOME/.bashrc" ;;
esac

# Check if RC file exists; create with markers if not
if [ ! -f "$RC_FILE" ]; then
  touch "$RC_FILE"
fi

# Idempotent RC update with markers — use LOCAL_SETUP_DIR variable, not hardcoded path
if ! grep -q '# >>> opencode setup >>>' "$RC_FILE" 2>/dev/null; then
  cat >> "$RC_FILE" << RCEOF
# >>> opencode setup >>>
export OPENCODE_LOCAL_SETUP_DIR="$LOCAL_SETUP_DIR"
# <<< opencode setup <<<
RCEOF
fi

# ---- Safe shell escape ----
# Produces a single-quoted string safe for shell exports.
# If value contains single quotes, uses dollar-quote syntax.
shell_escape_val() {
  local val="$1"
  if [[ "$val" != *"'"* ]]; then
    printf "'%s'" "$val"
  else
    local escaped="${val//\'/\'\\'\'}"
    printf "'%s'" "$escaped"
  fi
}

# Write a safe export line to temp env file
write_env() {
  local key="$1" val="$2"
  printf 'export %s=%s\n' "$key" "$(shell_escape_val "$val")" >> "$ENV_LOCAL.tmp.$$"
}

# ---- Node.js check ----
command -v node >/dev/null 2>&1 || fail "Node.js not found — install Node.js >= 18 first."
NODE_MAJOR="$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1)"
if [ -n "$NODE_MAJOR" ] && [ "$NODE_MAJOR" -lt 18 ] 2>/dev/null; then
  fail "Node.js v$NODE_MAJOR found but v18+ required."
fi

# ---- language ----
LANG_WORD=""
while true; do
  printf "  Dil / Language / Yazyk (tr / us / ru): "
  read -r lang
  case "${lang:-}" in
    tr)
      LANG_WORD="Turkce"
      L_USER_ASK="Kullanici adin ne?"
      L_ADDR_ASK="Sana nasil hitap edilsin?"
      L_ADDR_DEF="Tealax"
      L_GH_INFO="Birincil: GitHub API key. Bos birakirsan GitHub MCP kapali kurulur."
      L_GH_ASK="GitHub API key'ler - birden fazla ise virgulle ayir (ENTER = atla):"
      L_BRAVE_ASK="Brave API key (ENTER = atla):"
      L_PERSONA_HEAD="Agent persona kaynagi sec:"
      L_PERSONA_OPT1="  [1] Yerel persona (ag gerektirmez, dahiliVarsayilan)"
      L_PERSONA_OPT2="  [2] Uzak onerilen persona (sunucudan guncellenebilir)"
      L_PERSONA_ASK="Secim numarasi (ENTER = 1):"
      L_DONE_HEAD="KURULUM TAMAMLANDI!"
      L_RUN_HINT="[>] Baslat: opencode"
      L_KEY_KEEP_ASK="Mevcut key kullanilsin mi?"
      break ;;
    us)
      LANG_WORD="English"
      L_USER_ASK="What is your username?"
      L_ADDR_ASK="How should the agent address you?"
      L_ADDR_DEF="Boss"
      L_GH_INFO="Primary: GitHub API key(s). Leave empty to install GitHub MCP disabled."
      L_GH_ASK="GitHub API keys - separate multiple with commas (ENTER = skip):"
      L_BRAVE_ASK="Brave API key (ENTER = skip):"
      L_PERSONA_HEAD="Choose agent persona source:"
      L_PERSONA_OPT1="  [1] Local persona (no network needed, built-in default)"
      L_PERSONA_OPT2="  [2] Remote recommended persona (updatable from server)"
      L_PERSONA_ASK="Option number (ENTER = 1):"
      L_DONE_HEAD="SETUP COMPLETE!"
      L_RUN_HINT="[>] Launch: opencode"
      L_KEY_KEEP_ASK="Use existing key?"
      break ;;
    ru)
      LANG_WORD="Russkiy"
      L_USER_ASK="Vashe imya polzovatelya?"
      L_ADDR_ASK="Kak k vam obrashchatsya?"
      L_ADDR_DEF="Tealax"
      L_GH_INFO="Pervichnyy: GitHub API klyuchi. Pustoy = GitHub MCP vyklyuchen."
      L_GH_ASK="GitHub API klyuchi - neskolko cherez zapyatuyu (ENTER = propustit):"
      L_BRAVE_ASK="Brave API key (ENTER = propustit):"
      L_PERSONA_HEAD="Vyberite istochnik personalii agenta:"
      L_PERSONA_OPT1="  [1] Lokal'naya personaliya (bez seti, vstroyennyy standart)"
      L_PERSONA_OPT2="  [2] Udalennaya rekomenduyemaya personaliya (obnovlyayetsya s servera)"
      L_PERSONA_ASK="Nomer varianta (ENTER = 1):"
      L_DONE_HEAD="USTANOVKA ZAVERSHENA!"
      L_RUN_HINT="[>] Zapusk: opencode"
      L_KEY_KEEP_ASK="Ispol'zovat' sushchestvuyushchiy klyuch?"
      break ;;
    "") lang="tr"   # ENTER selects the default without looping forever
       LANG_WORD="Turkce"
       L_USER_ASK="Kullanici adin ne?"
       L_ADDR_ASK="Sana nasil hitap edilsin?"
       L_ADDR_DEF="Tealax"
       L_GH_INFO="Birincil: GitHub API key. Bos birakirsan GitHub MCP kapali kurulur."
       L_GH_ASK="GitHub API key'ler - birden fazla ise virgulle ayir (ENTER = atla):"
       L_BRAVE_ASK="Brave API key (ENTER = atla):"
       L_PERSONA_HEAD="Agent persona kaynagi sec:"
       L_PERSONA_OPT1="  [1] Yerel persona (ag gerektirmez, dahiliVarsayilan)"
       L_PERSONA_OPT2="  [2] Uzak onerilen persona (sunucudan guncellenebilir)"
       L_PERSONA_ASK="Secim numarasi (ENTER = 1):"
       L_DONE_HEAD="KURULUM TAMAMLANDI!"
       L_RUN_HINT="[>] Baslat: opencode"
       L_KEY_KEEP_ASK="Mevcut key kullanilsin mi?"
       break ;;
    *) echo "  ** type tr, us or ru **" ;;
  esac
done

# ---- Username (Personalization name separated from filesystem path) ----
DEFAULT_USER="${USER:-$(whoami 2>/dev/null || echo "$L_ADDR_DEF")}"
echo
printf "  %s (ENTER = %s): " "$L_USER_ASK" "$DEFAULT_USER"
read -r username
username="${username:-$DEFAULT_USER}"

defaddr="$L_ADDR_DEF"
printf "  %s (ENTER = %s): " "$L_ADDR_ASK" "$defaddr"
read -r addressing
addressing="${addressing:-$defaddr}"

# ---- Persona source ----
echo
echo "  $L_PERSONA_HEAD"
echo "  $L_PERSONA_OPT1"
echo "  $L_PERSONA_OPT2"
printf "  %s " "$L_PERSONA_ASK"
read -r persona
OC_PERSONA_MODE="local"
if [ "${persona:-}" = "2" ]; then
  OC_PERSONA_MODE="remote"
fi

echo
echo "  $L_GH_INFO"

# ---- GitHub keys (multi-token with auto-detect & verification) ----
HAS_GITHUB=""
gh_n=0
OC_GH_MULTI=""
GH_STATUS=""
GH_LOGIN=""
DETECTED_GH_KEY=""
DETECTED_GH_COUNT="1"

KIT_SCRIPTS="$(cd "$(dirname "$0")/scripts" && pwd)"
if [ -f "$KIT_SCRIPTS/verify-credentials.mjs" ]; then
  DETECT_OUTPUT="$(node "$KIT_SCRIPTS/verify-credentials.mjs" detect-github 2>/dev/null || true)"
  if [ -n "$DETECT_OUTPUT" ]; then
    while IFS='=' read -r k v; do
      case "$k" in
        STATUS) GH_STATUS="$v" ;;
        LOGIN)  GH_LOGIN="$v" ;;
        KEY)    DETECTED_GH_KEY="$v" ;;
        COUNT)  DETECTED_GH_COUNT="$v" ;;
      esac
    done <<< "$DETECT_OUTPUT"
  fi
fi

if [ "$GH_STATUS" = "LIVE" ]; then
  echo "  [+] GitHub API key bulundu ve dogrulandi (aktif / live: @$GH_LOGIN)"
  [ "$DETECTED_GH_COUNT" -gt 1 ] 2>/dev/null && echo "      Havuzda $DETECTED_GH_COUNT adet token tespit edildi."
  printf "  %s (ENTER = evet / kullan, yeni key girmek icin yazin): " "$L_KEY_KEEP_ASK"
  read -r keep_gh
  if [ -z "$keep_gh" ]; then
    HAS_GITHUB=1
    if [ "$DETECTED_GH_COUNT" -gt 1 ] 2>/dev/null; then
      OC_GH_MULTI=1
    fi
  else
    ghkey="$keep_gh"
  fi
elif [ "$GH_STATUS" = "EXISTS" ]; then
  echo "  [+] Kayitli GitHub API key bulundu (otomatik aktif)"
  printf "  %s (ENTER = evet / kullan, yeni key girmek icin yazin): " "$L_KEY_KEEP_ASK"
  read -r keep_gh
  if [ -z "$keep_gh" ]; then
    HAS_GITHUB=1
    if [ "$DETECTED_GH_COUNT" -gt 1 ] 2>/dev/null; then
      OC_GH_MULTI=1
    fi
  else
    ghkey="$keep_gh"
  fi
elif [ "$GH_STATUS" = "INVALID" ]; then
  echo "  [!] Kayitli GitHub API key gecersiz veya suresi dolmus (401 Unauthorized)."
  echo "      Lutfen yeni bir token girin."
fi

if [ -z "$HAS_GITHUB" ]; then
  if [ -z "${ghkey:-}" ]; then
    printf "  %s\n  " "$L_GH_ASK"
    read -r ghkey
  fi
  if [ -n "${ghkey:-}" ]; then
    OLD_IFS="$IFS"
    IFS=','
    set -f
    first_tok=""
    for tok in $ghkey; do
      tok="$(echo "$tok" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
      [ -z "$tok" ] && continue
      gh_n=$((gh_n+1))
      [ "$gh_n" -eq 1 ] && first_tok="$tok"
      export "GITHUB_API_KEY_$gh_n=$tok"
      write_env "GITHUB_API_KEY_$gh_n" "$tok"
    done
    set +f
    IFS="$OLD_IFS"
    if [ "$gh_n" -gt 0 ]; then
      HAS_GITHUB=1
      export GITHUB_API_KEY="$first_tok"
      write_env "GITHUB_API_KEY" "$first_tok"
      if [ "$gh_n" -gt 1 ]; then
        OC_GH_MULTI=1
        write_env "GITHUB_TOKEN_COUNT" "$gh_n"
        echo "  [+] $gh_n GitHub key(s) saved (GITHUB_API_KEY_1..N). Runtime rotator enabled."
      else
        echo "  [+] GITHUB_API_KEY saved."
      fi
    fi
  fi
fi

# ---- Brave ----
HAS_BRAVE=""
BRAVE_STATUS=""
if [ -f "$KIT_SCRIPTS/verify-credentials.mjs" ]; then
  DETECT_BRAVE="$(node "$KIT_SCRIPTS/verify-credentials.mjs" detect-brave 2>/dev/null || true)"
  if [ -n "$DETECT_BRAVE" ]; then
    while IFS='=' read -r k v; do
      case "$k" in
        STATUS) BRAVE_STATUS="$v" ;;
      esac
    done <<< "$DETECT_BRAVE"
  fi
fi

if [ "$BRAVE_STATUS" = "EXISTS" ]; then
  echo "  [+] Brave API key bulundu"
  printf "  %s (ENTER = evet / kullan, yeni key girmek icin yazin): " "$L_KEY_KEEP_ASK"
  read -r keep_brave
  if [ -z "$keep_brave" ]; then
    HAS_BRAVE=1
  else
    bravekey="$keep_brave"
  fi
fi

if [ -z "$HAS_BRAVE" ]; then
  if [ -z "${bravekey:-}" ]; then
    echo
    printf "  %s\n  " "$L_BRAVE_ASK"
    read -r bravekey
  fi
  if [ -n "${bravekey:-}" ]; then
    export BRAVE_API_KEY="$bravekey"
    write_env "BRAVE_API_KEY" "$bravekey"
    HAS_BRAVE=1
    echo "  [+] BRAVE_API_KEY saved."
  fi
fi

# ---- OpenAI-compatible provider (V2 native "providers" map) ----
echo
echo "  OpenAI-compatible provider (OpenCode v2 'providers'):"
printf "  Provider ID (ENTER = 9router): "
read -r prov_id
prov_id="${prov_id:-9router}"
printf "  Base URL with /v1 (ENTER = http://127.0.0.1:20128/v1): "
read -r prov_base
prov_base="${prov_base:-http://127.0.0.1:20128/v1}"
printf "  Model IDs, comma separated (ENTER = discover from /v1/models): "
read -r prov_models
printf "  API key (ENTER = keep existing OPENCODE_API_KEY): "
read -r prov_key
if [ -n "$prov_key" ]; then
  export OPENCODE_API_KEY="$prov_key"
  write_env "OPENCODE_API_KEY" "$prov_key"
  echo "  [+] OPENCODE_API_KEY saved (config stores only {env:OPENCODE_API_KEY})."
fi
export OC_PROVIDER_ID="$prov_id" OC_PROVIDER_BASE_URL="$prov_base" \
       OC_PROVIDER_MODELS="${prov_models:-}" OC_PROVIDER_DISCOVER=1 \
       OC_PROVIDER_KEY_ENV="OPENCODE_API_KEY"

# Persist kit root for update-checker (npm packages can't find repo root via import.meta.url)
KIT_ROOT="$(dirname "$OC_SOURCE")"
export OC_KIT_DIR="$KIT_ROOT"
write_env "OC_KIT_DIR" "$KIT_ROOT"

# ---- Atomic .env.local commit ----
# Preserve user-added lines outside markers, replace only our section
ENV_MARKER_START="# >>> better-opencode credentials >>>"
ENV_MARKER_END="# <<< better-opencode credentials <<<"
if [ -f "$ENV_LOCAL" ]; then
  awk -v start="$ENV_MARKER_START" -v end="$ENV_MARKER_END" '
    $0 == start { skip = 1; next }
    $0 == end { skip = 0; next }
    !skip { print }
  ' "$ENV_LOCAL" > "$ENV_LOCAL.user.$$" 2>/dev/null || : > "$ENV_LOCAL.user.$$"
else
  : > "$ENV_LOCAL.user.$$"
fi

{
  cat "$ENV_LOCAL.user.$$"
  echo "$ENV_MARKER_START"
  cat "$ENV_LOCAL.tmp.$$" 2>/dev/null || true
  echo "$ENV_MARKER_END"
  echo
} > "$ENV_LOCAL"

chmod 600 "$ENV_LOCAL"
rm -f "$ENV_LOCAL.tmp.$$" "$ENV_LOCAL.user.$$"

# ---- Create target dirs ----
mkdir -p "$TARGET_DIR" 2>/dev/null || fail "Cannot create target directory: $TARGET_DIR"

# ---- Run shared engine ----
export OC_SOURCE OC_TARGET="$TARGET_DIR" OC_USERNAME="$username" \
       AGENT_USERNAME="$username" \
       OC_LANGUAGE="$LANG_WORD" OC_ADDRESSING="$addressing" \
       HAS_GITHUB="${HAS_GITHUB:-}" HAS_BRAVE="${HAS_BRAVE:-}" \
       OC_PERSONA_MODE="$OC_PERSONA_MODE" OC_GH_MULTI="${OC_GH_MULTI:-}" \
       OC_PROVIDER_ID="$OC_PROVIDER_ID" OC_PROVIDER_BASE_URL="$OC_PROVIDER_BASE_URL" \
       OC_PROVIDER_MODELS="$OC_PROVIDER_MODELS" OC_PROVIDER_DISCOVER="$OC_PROVIDER_DISCOVER" \
       OC_PROVIDER_KEY_ENV="$OC_PROVIDER_KEY_ENV" OPENCODE_API_KEY="${OPENCODE_API_KEY:-}"

BUILD_SCRIPT="$KIT_SCRIPTS/build-config.mjs"
if [ ! -f "$BUILD_SCRIPT" ]; then
  fail "build-config.mjs not found. Ensure scripts/ directory is present."
fi

echo
echo "  ============================================"
echo "  $L_DONE_HEAD"
echo "    User:    $username"
echo "    Address: $addressing"
echo "    Lang:    $LANG_WORD"
echo "    Target:  $TARGET_DIR"
if [ -n "$HAS_GITHUB" ]; then
  if [ -n "$OC_GH_MULTI" ]; then
    echo "    GitHub MCP: ON (multi-token auto-rotator)"
  else
    echo "    GitHub MCP: ON"
  fi
else
  echo "    GitHub MCP: off (no key)"
fi
[ -n "$HAS_BRAVE" ]  && echo "    Brave:      ON" || echo "    Brave:      off (no key)"
echo "    Persona:    $OC_PERSONA_MODE"
echo "  ============================================"
echo
echo "  [1/4] Running build-config..."
node "$BUILD_SCRIPT" || fail "build-config.mjs failed"
echo "        OK"

echo
echo "  ============================================"
echo "  $L_DONE_HEAD"
echo "  ============================================"
echo
echo "  $L_RUN_HINT"
echo "  (credentials stored in $ENV_LOCAL — restart your terminal or 'source $RC_FILE')"
echo
