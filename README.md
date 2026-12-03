# 旅途足迹 · Travel Traces (v2)

基于 **Vue 3 + TypeScript + Tailwind CSS + Leaflet (Canvas)** 构建的轻量级个人飞行与铁路足迹可视化平台。

- **飞机行程**：基于 OurAirports 全球 **5,300+** 商用机场真实 WGS-84 坐标，自动生成球面大圆航线（Slerp）并支持跨日界线平滑分段。
- **铁路行程**：结合 [RailLog 开放 API](https://raillog.top/api-docs/) 历史时刻表（获取精准经停站序列、到发时刻与官方里程）与 Rail-Globe OSM 铁路拓扑图（海外线路回退至 BRouter 铁路路由），在本地通过 Dijkstra 寻路绘出贴合真实铁轨的铁路轨迹；所有时刻表与铁轨几何均增量缓存至仓库，CI/CD 零外部网络依赖。
- **全球免费 OSM 底图**：全程直连标准 OpenStreetMap 免费全球瓦片，极简模式自动为浅色/深色主题柔化或暗化底图以突出轨迹，支持一键切换原色 OSM 底图，并支持叠加 OpenRailwayMap 全球铁路线网图层。
- **高性能低开销**：Leaflet 统一 Canvas 渲染器，无高耗电常驻动画循环，数百条全球轨迹丝滑缩放与拖拽。

---

## 📁 目录结构

```text
Ticket/
├── .github/workflows/deploy.yml   # GitHub Actions 离线自动化构建与 Pages 部署
├── data/
│   ├── my_trips.csv               # 个人出行记录主数据源（日常维护）
│   ├── airports_global.json       # OurAirports + 中文名合并全球机场坐标库 (<500KB)
│   ├── station_geo.json           # 全国 3276+ 火车站 WGS-84 经纬度基准
│   └── rail_cache.json            # RailLog 时刻表 + BRouter 铁轨几何离线缓存
├── scripts/
│   ├── build_airports.py          # 从 OurAirports 更新全球机场库
│   ├── preprocess.py              # 核心预处理脚本（支持 --sync 在线同步 / 默认纯离线构建）
│   └── verify.sh                  # 一键全量质量门禁脚本
├── public/data/
│   ├── trips.json                 # 预处理输出：结构化行程明细与轨线
│   └── locations.json             # 预处理输出：已打卡机场与车站索引
├── src/
│   ├── core/geo.ts                # 球面 Haversine 测距、大圆 Slerp、统计计算
│   ├── stores/useTravelStore.ts   # 全局筛选、选中、主题与底图状态
│   └── components/                # TravelMap / StatsCard / ControlBar / TripDrawer / TripDetailCard
└── tests/unit/                    # Vitest 地理算法与数据完整性测试
```

---

## 📝 记录个人行程 (`data/my_trips.csv`)

直接编辑 `data/my_trips.csv` 即可，支持向后兼容的 6 列格式及可选扩展列 `model`、`seat`：

```csv
date,type,code,from,to,notes,model,seat
2024-05-01,flight,CA1501,PEK,SHA,首都-虹桥 国航公务出差,A350-900,公务舱
2024-05-04,hsr,G1,北京南,上海虹桥,复兴号 京沪标杆,CR400AF,二等座
2024-08-12,train,Z1,北京西,长沙,夕发朝至直达特快,25T,软卧
```

- `date`: 日期 (`YYYY-MM-DD`)
- `type`: `flight`（飞行）、`hsr`（高铁动车）或 `train`（普速列车；G/C/D 开头自动归为高铁，其余归为普速）
- `code`: 航班号（如 `CA1501`）或车次号（如 `G1`, `Z1`）
- `from` / `to`: 飞机填写机场 IATA 三字码（如 `PEK`, `NRT`, `JFK`）；火车填写站名（如 `北京南`, `上海虹桥`）
- `notes` / `model` / `seat`: 选填备注、机型/车型、舱位/席别

---

## 🛠️ 本地运行与数据同步

### 1. 安装前端依赖
```bash
npm install
```

### 2. 新增火车行程后在线同步时刻表与铁轨几何
```bash
npm run data:sync
```
> 仅针对未缓存的车次和站点区间请求 RailLog API、Rail-Globe 铁路拓扑（海外回退 BRouter）及 OSM Nominatim，并将抽稀后的时刻表与铁轨几何增量保存至 `data/rail_cache.json`。

### 3. 纯离线构建静态数据并启动预览
```bash
npm run data:build
npm run dev
```

### 4. 全量质量门禁校验
```bash
bash scripts/verify.sh --all
```

---

## 🚀 部署至 GitHub Pages

1. 在本地完成 `npm run data:sync` 后，将 `data/my_trips.csv` 与更新后的 `data/rail_cache.json` 提交并推送到 `main` 分支。
2. GitHub Actions 将执行 **100% 离线** 的 `python3 scripts/preprocess.py`、`npm test`、`npm run build` 并自动发布至 GitHub Pages。
