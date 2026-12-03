#!/usr/bin/env bash
# scripts/verify.sh - Travel Traces (Ticket v2) 自动化门禁校验脚本

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

MODE="all"
if [ "${1:-}" = "--fast" ]; then
  MODE="fast"
fi

echo "=================================================="
echo "🚀 开始执行质量门禁校验 (模式: $MODE)"
echo "=================================================="

echo "🐍 [Gate 1/4] 离线数据预处理管线校验..."
python3 scripts/preprocess.py

echo "🧪 [Gate 2/4] 前端单元测试 (Vitest)..."
npm test

if [ "$MODE" = "all" ]; then
  echo "📦 [Gate 3/4] TypeScript 严格检查与 Vite 生产打包..."
  npm run build

  echo "🛡️ [Gate 4/4] Git 暂存区与 1MB 单文件体积审计..."
  for data_file in data/airports_global.json data/rail_cache.json public/data/trips.json public/data/locations.json; do
    if [ -f "$data_file" ]; then
      size=$(wc -c < "$data_file")
      if [ "$size" -ge 1048576 ]; then
        echo "❌ 数据文件超过 1MB 限制: $data_file ($size bytes)"
        exit 1
      fi
    fi
  done

  STAGED_FILES=$(git diff --cached --name-only 2>/dev/null || true)
  if [ -n "$STAGED_FILES" ]; then
    FORBIDDEN_MATCHES=$(echo "$STAGED_FILES" | grep -E '\.(wasm|tsbuildinfo|pyc|so|dylib|dll|zip|tar\.gz)$|^(node_modules|dist|target|\.tools|rail-globe|__pycache__)/' || true)
    if [ -n "$FORBIDDEN_MATCHES" ]; then
      echo "❌ 发现禁止入库的文件被暂存:"
      echo "$FORBIDDEN_MATCHES"
      exit 1
    fi
  fi
fi

echo "=================================================="
echo "✅ 所有质量门禁校验全部通过！"
echo "=================================================="
