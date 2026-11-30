# Sourced by android/gradlew and scripts/android-release.sh (POSIX sh). Single source of truth for the
# Node used by every Node-based Gradle task (expo-constants -> @expo/env needs util.parseEnv, React Native
# bundling, autolinking, codegen).
#
# Required range = the installed SDK's own engines.node (react-native 0.88.1 / expo 58):
#   ^22.13.0 || ^24.3.0 || >=26     -> Node 22 LTS is the target (.nvmrc).
#
# Why this exists: Gradle resolves `node` from the PATH of the process that STARTED the Gradle
# daemon, and daemons are shared between launchers (terminal, IDE, GUI apps). One launcher with
# an old Node (system /usr/local/bin Node 18, or a shell on `nvm use 18`) poisons every later
# build. So: pick a supported Node BEFORE Gradle starts, put it first on PATH, and never fall
# back silently to an unsupported one.
hc_node_ok() {
  [ -x "$1" ] && "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number);const ok=(a===22&&b>=13)||(a===24&&b>=3)||a>=26;process.exit(ok&&typeof require("node:util").parseEnv==="function"?0:1)' >/dev/null 2>&1
}

hc_cur=$(command -v node 2>/dev/null || true)
if [ -n "$hc_cur" ] && hc_node_ok "$hc_cur"; then
  hc_node=$hc_cur
else
  hc_node=
  for hc_d in $(ls -d "${NVM_DIR:-$HOME/.nvm}"/versions/node/v22.* 2>/dev/null | sort -V -r); do
    if hc_node_ok "$hc_d/bin/node"; then hc_node="$hc_d/bin/node"; break; fi
  done
  if [ -z "$hc_node" ]; then
    {
      echo "ERROR: this project needs Node ^22.13.0 (Node 22 LTS), but the Node on PATH is: ${hc_cur:-none} ($([ -n "$hc_cur" ] && "$hc_cur" -v 2>/dev/null))"
      echo "       and no supported Node was found under ${NVM_DIR:-$HOME/.nvm}/versions/node. Install one:  nvm install 22"
    } >&2
    exit 1
  fi
  echo "NOTE: Node on PATH (${hc_cur:-none}) is not supported by this SDK; using $hc_node" >&2
  PATH="$(dirname "$hc_node"):$PATH"
  export PATH
fi
echo "Node for Gradle: $("$hc_node" -v) at $hc_node" >&2
