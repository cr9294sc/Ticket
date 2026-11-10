#!/usr/bin/env bash
# scripts/verify.sh - China Travel Traces (Ticket) 自动化门禁校验脚本

set -euo pipefail

# 自动补充局部工具路径
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ -d "$ROOT_DIR/.tools/node/bin" ]; then
  export PATH="$ROOT_DIR/.tools/node/bin:$PATH"
fi
if [ -d "$HOME/.cargo/bin" ]; then
  export PATH="$HOME/.cargo/bin:$PATH"
fi

MODE="all"
if [ "${1:-}" = "--fast" ]; then
  MODE="fast"
fi

echo "=================================================="
echo "🚀 开始执行质量门禁校验 (模式: $MODE)"
echo "=================================================="

# 1. Rust 内核校验
echo "🦀 [Gate 1/5] Rust WASM 内核检查与单元测试..."
if command -v cargo >/dev/null 2>&1; then
  cargo check --manifest-path crates/geo-core/Cargo.toml
  cargo test --manifest-path crates/geo-core/Cargo.toml
else
  echo "⚠️ 未检测到 cargo，跳过本地 Rust 门禁 (CI 环境将执行全量 Rust 测试)"
fi

# 2. Python 数据预处理与路由校验
echo "🐍 [Gate 2/5] 数据预处理与离线路由管线校验..."
if command -v python3 >/dev/null 2>&1; then
  python3 scripts/preprocess.py
else
  echo "❌ 未检测到 python3，请检查 Python 环境"
  exit 1
fi

# 3. 前端单元测试 (Vitest)
echo "🧪 [Gate 3/5] 前端数学、投影与交互单元测试 (Vitest)..."
if command -v npm >/dev/null 2>&1; then
  npm test
else
  echo "❌ 未检测到 npm，请检查 Node 环境"
  exit 1
fi

if [ "$MODE" = "all" ]; then
  # 4. 拼音索引数据库构建与前端生产打包
  echo "📦 [Gate 4/5] 检索索引构建与前端生产打包 (vue-tsc + vite build)..."
  node scripts/build_search_db.mjs
  npm run build

  # 5. Git 暂存区与大文件泄漏检查
  echo "🛡️ [Gate 5/5] Git 暂存区与数据泄漏审计..."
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
echo "✅ 所有质量门禁校验全部通过！可以安全执行 Git 提交。"
echo "=================================================="
