# AGENTS.md - China Travel Traces (Ticket) 协同开发智能体操作指南

本项目是一个由 Rust WASM 高性能地理计算内核与 Vue 3 / Canvas 2D / MapLibre 科学可视化前端深度融合构建的**个人飞行与高铁足迹可视化平台（China Travel Traces / Ticket）**。
所有在此代码库工作的智能体（Agents）必须严格遵守以下工程规范与行为准则。

---

## Git Commit Convention

- After every code change, write a Git commit title in **Chinese**, following the Angular commit convention.
- Commit title format: `<type>(<scope>): <subject>`, where `type` is one of `feat`, `fix`, `refactor`, `docs`, `style`, `test`, `chore`; `scope` is an optional module or feature area (e.g. `map`, `render`, `wasm`, `router`, `data`, `ui`, `test`, `ci`); and `subject` is a concise Chinese description, typically under 50 characters.

### 常用 Scope 模块划分

- `map`: 地图投影 (Albers China / Web Mercator)、MapLibre GL 集成、底图矢量图层、视口变换与视锥裁剪
- `render`: Canvas 2D 绘图引擎、大圆贝塞尔弧线、流光粒子循环系统、LOD 细节层次衰减与渲染管线
- `wasm` 或 `geo`: Rust WASM 地理计算内核 (`geo-core`)、Haversine 球面测距、省份多边形相交/跨越判定、文字标签防碰撞避让算法
- `router`: 全国高铁路网拓扑、Dijkstra 最短路径路由、RDP 折线抽稀、离线路由缓存
- `data` 或 `etl`: `my_trips.csv` 数据清洗预处理、车站经纬度映射、航司品牌色彩提取、IATA 代码索引、拼音检索库生成
- `ui`: 仪表盘统计卡片、时间轴滑块、行程列表抽屉、行程新增/编辑弹窗、明暗双主题状态机、Tooltip 悬浮卡片
- `test`: 前端 Vitest 单元测试、Rust 算法对账与边界测试
- `ci`: GitHub Actions 自动化部署流水线、WASM 构建、GitHub Pages 发布
- `docs`: 技术架构文档、操作手册、README 说明更新

### Commit 示例

- `feat(wasm): 添加基于多边形射线相交算法的航线跨越省份快速判定`
- `feat(router): 支持高铁停靠站点缺失时的全国高铁路网 Dijkstra 拓扑路由寻路`
- `feat(render): 实现航司品牌主色渐变贝塞尔弧线与流光粒子循环系统`
- `fix(data): 修复特定机场三字码别名映射缺失导致的坐标解析异常`
- `fix(map): 解决滚轮连续缩放导致的 2D 仿射变换矩阵抖动问题`
- `refactor(render): 重构 Canvas 2D 渲染分层并优化视口外要素包围盒裁剪`
- `style(ui): 调整深色模式下时间轴滑块的高对比度视觉配色`
- `test(unit): 补充大圆航线球面线性插值端点及矩阵逆变换对账测试`
- `docs(readme): 补充 Rust WASM 本地编译与数据预处理工作流说明`
- `chore(deps): 升级 Vuetify 4 与 MapLibre GL 依赖版本`

---

## 核心架构与目录分工

1. **`src/`**：前端核心工程源码（Vue 3 + TypeScript + TailwindCSS + Vuetify + Canvas 2D / MapLibre GL）
   - `core/canvas/`：Canvas 2D 渲染核心（`RenderEngine.ts` 动画帧调度、`layers/` 底图/轨迹/站点分层渲染、离屏缓冲与粒子循环）
   - `core/geo/`：空间投影与几何转换（`projection.ts` Albers 投影转换、`trajectory.ts` 二次贝塞尔弧线控制点精算、`maplibreGeo.ts`）
   - `core/math/`：高精数学计算（`matrix.ts` 2D 仿射变换矩阵与以鼠标为中心的连续缩放逆矩阵、`hitTest.ts` 鼠标悬停射线拾取与曲线碰撞判定）
   - `core/wasm.ts` & `src/wasm/`：Rust WASM 胶水绑定与模块封装（`geo_core_bg.wasm` 属于编译产物）
   - `core/io.ts` & `core/db.ts`：行程导入导出与 IndexedDB 离线存储管理
   - `components/`：Vue 3 视图组件（`MapCanvas.vue`, `DashboardOverlay.vue`, `FilterToolbar.vue`, `TimelineSlider.vue`, `TripListDrawer.vue`, `TripEntryModal.vue`, `PlaceInput.vue`, `ThemeToggle.vue`, `TripTooltip.vue` 等）
   - `stores/`：响应式状态管理（`useTripStore.ts` 轨迹与多维过滤、`useThemeStore.ts` 亮暗主题状态机、`useUiStore.ts` 交互控制）
   - `types/`：TypeScript 严格类型定义（`travel.d.ts`）
2. **`crates/geo-core/`**：Rust 原生计算内核（通过 `wasm-bindgen` 导出为 WebAssembly）
   - `src/lib.rs`：
     - 球面大圆测距（`haversine` / `great_circle_km`）
     - 铁路折算里程测算（`rail_km` 基于折线段累加与 $1.15$ 弯曲系数）
     - 大圆插值点生成（`great_circle_points` 球面线性插值 Slerp）
     - 中国省份相交与航线穿越判定（`ProvinceIndex`、点在环内判定、线段相交检测）
     - 标签防碰撞避让系统（`resolve_labels` 基于面积与重要度权重的贪心防遮挡算法）
   - `Cargo.toml`：WASM 构建配置（`opt-level = "s"`, `lto = true`）
3. **`scripts/`**：数据预处理与离线地理路由构建管线
   - `preprocess.py`：核心预处理脚本（解析 `my_trips.csv`、关联机场/火车站经纬度、匹配航司色彩、生成全国高铁路网矢量，输出 `trips.json` 与 `locations.json`）
   - `rail_router.py`：高铁路网路由引擎（基于 Dijkstra 最短路径算法、RDP 曲线抽稀算法，并维护 `data/rail_routes_cache.json` 离线拓扑缓存）
   - `build_basemap.py`：全球矢量底图与一级行政区轻量化提取脚本
   - `build_search_db.mjs`：车站/机场/航司全拼与声母简拼索引数据库构建
   - `verify.sh`：一键全量质量门禁自动化校验脚本
4. **`data/`**：核心数据基准资产与用户行程
   - `my_trips.csv`：用户日常维护的真实出行记录（系统主数据输入源）
   - `airports.js`：全球/国内机场 IATA 代码、经纬度与航司品牌色彩配置库
   - `station_geo.json`：全国 3276+ 座火车站精确 WGS-84 经纬度
   - `trains_base.json`：全国高铁车次时刻与经停站点基准
   - `rail_routes_cache.json`：高铁路段拓扑真实线形离线缓存（保障 CI 零网络依赖）
   - `world.json`：全球基础大洲与国家地理轮廓
5. **`public/data/`**：预处理管线生成的生产级轻量化 JSON / GeoJSON 数据
   - `china_provinces.json`：中国标准省界与十段线 GeoJSON（权威合规基准）
   - `rail_network.json`：全国高铁路网拓扑矢量线形
   - `locations.json`：已打卡站点空间索引字典
   - `trips.json`：结构化行程明细与统计元数据
6. **`tests/`**：自动化测试套件
   - `tests/unit/`：基于 Vitest 的前端数学矩阵、大圆投影、射线拾取、轨迹计算、MapLibre 空间坐标映射及行程 I/O 单元测试
   - `crates/geo-core/src/lib.rs` 中的 Rust 原生单元测试
7. **`.github/workflows/deploy.yml`**：GitHub Actions 生产部署工作流

---

## 智能体行为与质量红线

1. **国家测绘版图合规红线（Map & Territory Integrity）**：
   - 涉及中国地图展示必须严格遵守国家测绘地理信息法律法规。
   - 必须规范、准确展示中国版图、十段线、台湾省、海南岛、南海诸岛及附属岛屿。
   - 严禁随意引入未审图号或国界线存在争议的第三方地图切片破坏版图完整性。
2. **真实测地坐标与空间几何严谨性（Geodetic & Coordinate Integrity）**：
   - 空间里程计算必须基于真实地球椭球体或球面大圆测地线（Haversine）或实测高铁路网折线里程，**严禁**在 Albers / Web Mercator 平面直接使用欧氏几何距离测距。
   - 统一坐标顺序：GeoJSON 与数据层严格遵循 `[lng, lat]`（经度在前，纬度在后），严禁坐标轴倒置混淆。
3. **渲染流畅度与 GC 抖动防线（Rendering Performance & Zero GC Stutter）**：
   - Canvas 2D 动画帧循环（`requestAnimationFrame`）中严禁高频 `new` 对象、拼接大字符串或触发大型垃圾回收。
   - 粒子系统与点阵计算应使用复用数组或 Float32Array 缓冲区，视口外元素使用 BBox 包围盒做粗筛剔除（LOD / Culling）。
4. **构建确定性与离线零外部网络依赖（Deterministic & Offline CI/CD）**：
   - 数据预处理脚本在生产与 CI 构建中严禁发起实时在线外部 API 请求（如商用逆地理编码、在线地图抓取），必须完全依赖本地数据基准库及 `rail_routes_cache.json` 离线缓存。
   - 确保 GitHub Actions 在纯净离线环境下 100% 确定性构建成功。
5. **用户私有数据资产保护（User Data Protection）**：
   - `data/my_trips.csv` 是用户的真实出行历史记录，任何自动化脚本、测试用例或代码重构**严禁**清空、破坏或写入虚假数据覆盖该文件；测试数据必须使用独立 Mock 夹具隔离。
6. **Rust WASM 交互与类型安全（WASM Memory & Type Boundary）**：
   - WASM 导出函数需具备严格输入校验与边界保护，杜绝浮点 NaN / Inf 传导引发 Panic。
   - 编译产物 `src/wasm/` 属于派生文件，已加入 `.gitignore`，严禁强行 `git add` 提交二进制 `.wasm` 破坏 Git 仓库体积。

---

## Context7 代码审计与依赖演进规范（Context7 Codebase Audit & Development Rule）

所有在此代码库工作的智能体在进行架构重构、依赖升级、API 签名验证、跨语言绑定或生成新功能代码前，**必须**使用 Context7 MCP 工具获取最新官方权威文档，严禁仅凭训练数据推测第三方库接口。

### 1. 依赖清单与版本自动审计（Dependency Manifest Inspection）
在审查或修改代码前，必须自动检查项目依赖清单以确认精准的目标库与版本定义：
- **前端与构建层**（`package.json`）：重点审查 `vue` (^3.5)、`vuetify` (^4.3)、`vite-plugin-vuetify` (^2.1)、`maplibre-gl` (^6.17)、`d3-geo` (^3.1)、`vite` (^6.0)、`vitest` (^5.0)、`tailwindcss` (^3.4) 及 `pinyin-pro` (^3.29)；
- **WASM 计算内核**（`crates/geo-core/Cargo.toml`）：重点审查 `wasm-bindgen` (0.2)、`serde` (1)、`serde_json` (1) 及 `serde-wasm-bindgen` (0.6)；
- **数据管线与离线路由**（`scripts/preprocess.py`, `scripts/rail_router.py`）：坚持纯 Python 3 标准库实现，严禁擅自引入外部 pip 依赖破坏构建离线性与确定性。

### 2. Context7 显式查询与版本对账工作流（Context7 Resolution & Query Workflow）
任何涉及外部库调用的设计或修改必须执行以下规范流程：
1. **解析库唯一标识符**：调用 `resolve-library-id`，传入规范库名与单点概念（如 `libraryName: "vuetify"`, `query: "auto import tree shaking"` 或 `libraryName: "maplibre-gl"`, `query: "map initialization MapOptions"`）；
2. **锁定官方权威版本**：优先选择官方高信誉（High Reputation）、高 Benchmark 匹配项，并在存在版本差异时使用显式版本 ID（如 `/vuetifyjs/vuetify/v4.2.4`、`/maplibre/maplibre-gl-js/v6.16.0`、`/wasm-bindgen/wasm-bindgen`）；
3. **精准单点查询**：通过 `query-docs` 按单一技术概念获取当前版本的 API 签名、配置范式及破坏性变更（Breaking Changes），切忌将多个不相关概念合并查询稀释召回质量。

### 3. 本地代码与官方基准比对重点（Codebase vs Documentation Checklist）
通过 Context7 比对文档时，重点排查并解决以下工程隐患：
- **跨语言绑定与内存边界**：审查 Rust 与 TypeScript 交互边界，排查 `JsValue` 频繁序列化引起的 GC 压力，计算密集型接口（如大圆插值 `great_circle_points`、省份穿透 `crossed`）严格采用扁平数组切片 `&[f64]`，确保内存效率；
- **按需引入与打包体积控制**：审查 UI 库导入模式，杜绝全量导入（如通配引入 `vuetify/components`），利用 `vite-plugin-vuetify` 提供的自动化 Treeshaking 特性控制生产打包体积；
- **地图渲染生命周期与投影对齐**：核对 MapLibre GL v6 的 WebGL 渲染管线、Style 规范与 Canvas 2D / Albers China 平面投影（`d3-geo`）的协同机制，确保 `[lng, lat]` 坐标系严格统一；
- **废弃 API 与破坏性变更排查**：在新版 Vite 6、Vitest 5 或 Vue 3.5 环境下，及时清理已弃用的钩子、配置属性及过时的测试断言语法。

---

## 代码提交前检查认证规范（Pre-Commit Verification Gates）

所有智能体与开发者在完成任务、执行 `git commit` 之前，**必须**完整运行并通过以下质量认证门禁。任何一项未通过均严禁提交代码！

### 一键全量认证命令

```bash
# 全量门禁校验（推荐在 git commit 前执行）
bash scripts/verify.sh --all

# 快速校验（日常开发快速反馈：Rust 内核测试、数据清洗与前端单元测试）
bash scripts/verify.sh --fast
```

### 分语言与分资产认证逻辑

#### 1. Rust WASM 内核代码认证（Rust WASM Gate）
- **编译器静态语法与类型检查**：
  ```bash
  cargo check --manifest-path crates/geo-core/Cargo.toml
  ```
  要求：全 Crate 扫描必须 0 错误，杜绝无效类型与内存安全隐患。
- **单元测试与极限几何性质测试**：
  ```bash
  cargo test --manifest-path crates/geo-core/Cargo.toml
  ```
  要求：包含大圆距离对账、球面插值端点收敛、省份多边形跨越穿透、标签防碰撞避让等测试用例全部 100% 通过。
- **WASM 打包编译测试（如修改了 Rust 导出接口）**：
  ```bash
  npm run build:wasm
  ```
  要求：通过 `wasm-pack` 正常编译至 `src/wasm/`，TS 类型定义完整导出。

#### 2. Python / Node 数据清洗与离线路由管线认证（Data Pipeline Gate）
- **数据清洗与大圆/高铁拓扑网络生成**：
  ```bash
  python3 scripts/preprocess.py
  ```
  要求：输出正确的里程统计与打卡站点索引，`locations.json` 与 `trips.json` 能够正常输出且结构合规。
- **拼音检索索引数据库构建**：
  ```bash
  npm run data:search
  ```
  要求：车站、机场与航司的全拼与声母简拼索引无缺失构建。

#### 3. 前端单元测试认证（Frontend Vitest Gate）
- **Vitest 自动化单元测试套件**：
  ```bash
  npm test
  ```
  要求：包含 2D 仿射变换矩阵运算（`matrix.test.ts`）、鼠标射线拾取与贝塞尔曲线碰撞（`hitTest.test.ts`）、大圆投影与测地线转换（`projection.test.ts`）、轨迹分段与弧线精算（`trajectory.test.ts`）、数据 I/O 序列化（`io.test.ts`）以及 MapLibre 坐标变换（`maplibreGeo.test.ts`）在内的全部单元测试 100% 通过。

#### 4. TypeScript 严格类型与生产打包认证（TypeScript & Vue Gate）
- **Vue / TypeScript 严格类型扫描与 Vite 生产打包**：
  ```bash
  npm run build
  ```
  要求：通过 `vue-tsc -b` 全量类型检查，零 TypeScript 类型报错，且 `vite build` 生产资源成功打包至 `dist/`。

#### 5. Git 暂存区与资产安全隔离红线（Data Leakage Gate）
- **暂存区（Staging Area）自动审计**：
  ```bash
  git diff --cached --name-only
  ```
- **禁止入库清单**：
  - 严禁暂存依赖与编译产物：`node_modules/`、`dist/`、`target/`、`src/wasm/`、`__pycache__/`、`rail-globe.github.io-main/`；
  - 严禁暂存二进制或系统临时文件：`*.wasm`、`*.tsbuildinfo`、`*.pyc`、`*.tar.gz`、`*.zip`；
  - 严格限制单文件提交大小：任何单个暂存文件不得超过 **1MB**（1,048,576 字节）。

#### 6. 文档与规范同步规范（Documentation Consistency Gate）
- 任何架构升级、新增算子或流程调整，必须同步更新 `README.md` 与操作指南；
- Git Commit Message 必须严格遵循中文 Angular Commit 规范，格式为 `<type>(<scope>): <subject>`。
