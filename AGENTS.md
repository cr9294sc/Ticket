# AGENTS.md - Travel Traces (Ticket v2) 协同开发智能体操作指南

本项目是一个由 **Vue 3 + TypeScript + Tailwind CSS + Leaflet (Canvas)** 构建的轻量级个人飞行与铁路足迹可视化平台（Travel Traces / Ticket v2）。
所有在此代码库工作的智能体（Agents）必须严格遵守以下工程规范与行为准则。

---

## Git Commit Convention

- After every code change, write a Git commit title in **Chinese**, following the Angular commit convention.
- Commit title format: `<type>(<scope>): <subject>`, where `type` is one of `feat`, `fix`, `refactor`, `docs`, `style`, `test`, `chore`; `scope` is an optional module or feature area (e.g. `map`, `geo`, `data`, `ui`, `test`, `ci`, `docs`); and `subject` is a concise Chinese description, typically under 50 characters.

---

## 核心架构与目录分工

1. **`src/`**：前端源码（Vue 3 + TypeScript + Tailwind CSS + Lucide + Leaflet）
   - `types/travel.ts`：核心 TypeScript 类型定义（严格遵循 `[lng, lat]` WGS-84 坐标顺序）
   - `core/geo.ts`：球面 Haversine 测距、大圆弧线 Slerp（含 ±180° 跨日界线分段）、`toLeafletLatLng` 坐标转换及统计计算
   - `core/routes.ts`：交通方式语义常量表（`TRIP_TYPE_META`）、热力梯度样式、定向车道偏移、方向箭头与屏幕空间折线距离计算
   - `composables/useSheetDismiss.ts`：移动端底部抽屉下拉关闭手势复用逻辑
   - `stores/useTravelStore.ts`：全局只读响应式状态与显式 Actions（`shallowRef` 数据承载、`AbortController` 竞态保护、筛选、选中、明暗主题、OSM/极简底图与铁路网开关）
   - `components/`：
     - `TravelMap.vue`：基于 Leaflet `preferCanvas: true` 与共享 `L.canvas` 渲染器的地图组件（含安全 DOM Tooltip 构造与聚合线路弹出选择器）
     - `StatsOverviewCard.vue`：左上角可折叠里程与花费统计卡片
     - `ControlBar.vue`：右上角筛选、底图切换、铁路网叠加与行程列表开关工具条
     - `TripListCard.vue`：右侧/移动端底部可折叠检索行程列表
     - `TripDetailCard.vue`：左下角行程详情卡片（火车展示 RailLog 完整经停站时刻表并支持点击站名定位）
     - `YearTimeline.vue`：年份时间轴筛选滑块（支持桌面拖拽与年份条形分布）
2. **`scripts/`**：纯 Python 3 标准库数据管线与质量门禁
   - `build_airports.py`：从 OurAirports 合并本地中文名构建 `data/airports_global.json`（<500KB）
   - `preprocess.py`：支持 `--sync` 在线增量同步 RailLog 历史时刻表、Rail-Globe OSM 铁路拓扑寻路（海外回退 BRouter）及缺失车站坐标至 `data/rail_cache.json`，默认模式 100% 离线生成 `public/data/trips.json` 与 `public/data/locations.json`
   - `verify.sh`：一键全量质量门禁校验脚本
3. **`data/`**：数据资产
   - `my_trips.csv`：用户维护的真实出行记录（**严禁破坏或写入虚假测试数据**）
   - `airports_global.json`：全球商用机场 WGS-84 坐标库
   - `station_geo.json`：全国火车站 WGS-84 坐标基准
   - `rail_cache.json`：RailLog 时刻表与真实铁轨折线离线缓存（保障 CI 零网络依赖）
4. **`tests/unit/`**：Vitest 自动化测试（地理算法与预处理数据完整性校验）
5. **`.github/workflows/deploy.yml`**：GitHub Actions 离线构建与 GitHub Pages 部署工作流

---

## 智能体行为与质量红线

1. **真实测地坐标与统一坐标顺序**：
   - 所有距离测算必须基于 WGS-84 球面 Haversine 或 RailLog/真实铁轨里程，严禁在平面投影下做欧氏测距。
   - 数据层与 `src/types/travel.ts` 严格使用 `[lng, lat]`；传给 Leaflet 时统一经由 `toLeafletLatLng()` 转为 `[lat, lng]`。
2. **渲染性能与零常驻动画**：
   - Leaflet 统一开启 `preferCanvas: true` 并复用单个 `L.canvas` 渲染器；禁止引入高频 `requestAnimationFrame` 粒子循环，保证任意设备丝滑流畅浏览。
3. **构建确定性与离线 CI/CD**：
   - `scripts/preprocess.py` 必须坚持纯 Python 3 标准库实现；默认无参模式与 GitHub Actions 构建严禁发起在线外部请求。
4. **用户私有数据资产保护**：
   - 严禁清空、覆盖或向 `data/my_trips.csv` 写入测试数据。
5. **Git 单文件体积限制**：
   - 严禁暂存 `node_modules/`、`dist/`、`__pycache__/`、大体积原始底图或超过 **1MB**（1,048,576 字节）的单文件。

---

## 代码提交前检查认证规范（Pre-Commit Verification Gates）

提交代码前必须运行并通过：

```bash
bash scripts/verify.sh --all
```

包含以下 4 项门禁：
1. `python3 scripts/preprocess.py`（离线数据预处理校验）
2. `npm test`（Vitest 前端单元测试与数据完整性测试）
3. `npm run build`（`vue-tsc -b` 严格类型检查与 Vite 生产打包）
4. `data/`、`public/data/` 单文件 < 1MB 与 Git 暂存区安全审计
