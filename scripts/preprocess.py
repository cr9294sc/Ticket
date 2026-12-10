#!/usr/bin/env python3
"""
preprocess.py
Travel Traces v2 data preprocessing & RailLog / Rail-Globe / BRouter sync pipeline.

Modes:
  python3 scripts/preprocess.py          # 100% offline deterministic build for CI & local dev
  python3 scripts/preprocess.py --sync   # Sync uncached rail timetables (RailLog), missing stations
                                         # (Rail-Globe / OSM Nominatim), and real railway geometries
                                         # (local Rail-Globe Dijkstra + BRouter fallback for overseas),
                                         # persist to data/rail_cache.json, then build public/data/*.json
"""

import argparse
import bisect
import csv
import heapq
import json
import math
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

try:
    from _io_utils import atomic_write_bytes, atomic_write_json, write_json_if_changed
except ImportError:
    from scripts._io_utils import atomic_write_bytes, atomic_write_json, write_json_if_changed

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
PUBLIC_DATA_DIR = os.path.join(BASE_DIR, "public", "data")
RAIL_GLOBE_CACHE_DIR = os.path.join(BASE_DIR, ".cache", "rail-globe")

TRIPS_CSV = os.path.join(DATA_DIR, "my_trips.csv")
AIRPORTS_JSON = os.path.join(DATA_DIR, "airports_global.json")
STATION_GEO_JSON = os.path.join(DATA_DIR, "station_geo.json")
RAIL_CACHE_JSON = os.path.join(DATA_DIR, "rail_cache.json")

OUT_TRIPS_JSON = os.path.join(PUBLIC_DATA_DIR, "trips.json")
OUT_LOCATIONS_JSON = os.path.join(PUBLIC_DATA_DIR, "locations.json")

EARTH_RADIUS_KM = 6371.0088
EARTH_CIRCUMFERENCE_KM = 40075.017
USER_AGENT = "Ticket-Travel-Traces/2.0 (https://github.com/travel-traces)"

RAILLOG_BASE = "https://api.raillog.top/api/train-timetables"
RAIL_GLOBE_GRAPH_URL = "https://rail-globe.github.io/data/graph.json"
RAIL_GLOBE_STATIONS_URL = "https://rail-globe.github.io/data/stations.geojson"
BROUTER_URL = "https://brouter.de/brouter"
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"

RDP_SIMPLIFY_EPSILON_DEG = 0.0018
MAX_HUB_SNAP_DISTANCE_KM = 12.0
HUB_BBOX_MARGIN_DEG = 0.15
ENDPOINT_ANCHOR_THRESHOLD_KM = 0.2
DETOUR_MIN_STRAIGHT_KM = 1.0
DETOUR_MAX_RATIO = 2.5
DETOUR_MAX_EXTRA_KM = 60.0
NOMINATIM_MIN_INTERVAL_S = 1.05
CHINA_LNG_MIN = 73.0
CHINA_LNG_MAX = 136.0
CHINA_LAT_MIN = 18.0
CHINA_LAT_MAX = 54.5
STRAIGHT_LINE_CACHE_MAX_KM = 15.0
RAIL_STRAIGHT_DISTANCE_MULTIPLIER = 1.15
HSR_PENALTY_FOR_CONVENTIONAL = 4.0
COORD_SCALE_FACTOR = 1e5
STITCH_DUPLICATE_EPSILON_DEG = 1e-5
NON_TRACK_EDGE_CLASSES = frozenset({"x", "y", "w"})
HSR_TRAIN_PREFIXES = ("G", "C", "D")


def haversine_km(lng1: float, lat1: float, lng2: float, lat2: float) -> float:
    rlng1, rlat1, rlng2, rlat2 = map(math.radians, (lng1, lat1, lng2, lat2))
    dlng = rlng2 - rlng1
    dlat = rlat2 - rlat1
    a = math.sin(dlat / 2.0) ** 2 + math.cos(rlat1) * math.cos(rlat2) * math.sin(dlng / 2.0) ** 2
    a = min(1.0, max(0.0, a))
    return 2.0 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def polyline_km(coords: list[list[float]]) -> float:
    total = 0.0
    for i in range(len(coords) - 1):
        total += haversine_km(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1])
    return total


def is_plausible_rail_track(straight_km: float, track_km: float) -> bool:
    """Reject graph paths that loop excessively relative to straight-line distance."""
    if straight_km < DETOUR_MIN_STRAIGHT_KM:
        return True
    max_allowed_km = max(straight_km * DETOUR_MAX_RATIO, straight_km + DETOUR_MAX_EXTRA_KM)
    return track_km <= max_allowed_km


def rdp_simplify(
    points: list[list[float]], epsilon: float = RDP_SIMPLIFY_EPSILON_DEG
) -> list[list[float]]:
    """Ramer-Douglas-Peucker polyline simplification (iterative stack)."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = True
    keep[-1] = True
    stack = [(0, len(points) - 1)]

    while stack:
        start, end = stack.pop()
        if end - start < 2:
            continue
        p1 = points[start]
        p2 = points[end]
        dx = p2[0] - p1[0]
        dy = p2[1] - p1[1]
        denom = math.hypot(dx, dy)

        max_dist = -1.0
        max_idx = start
        for i in range(start + 1, end):
            p = points[i]
            if denom > 0.0:
                dist = abs(dy * p[0] - dx * p[1] + p2[0] * p1[1] - p2[1] * p1[0]) / denom
            else:
                dist = math.hypot(p[0] - p1[0], p[1] - p1[1])
            if dist > max_dist:
                max_dist = dist
                max_idx = i

        if max_dist > epsilon:
            keep[max_idx] = True
            stack.append((start, max_idx))
            stack.append((max_idx, end))

    return [pt for pt, flag in zip(points, keep) if flag]


def http_get_json(url: str, timeout: int = 20, retries: int = 1):
    last_err = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            # RailLog uses HTTP 400/404 to signal that the snapshot lacks this train.
            if e.code in (400, 404):
                return None
            last_err = e
        except Exception as e:
            last_err = e
        if attempt < retries:
            time.sleep(1.0)
    raise RuntimeError(f"GET {url} failed: {last_err}") from last_err


def download_file_if_missing(url: str, dest_path: str, timeout: int = 45) -> None:
    if os.path.exists(dest_path) and os.path.getsize(dest_path) > 0:
        return
    print(f"[Sync] Downloading {url} -> {dest_path} ...", flush=True)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = resp.read()
    atomic_write_bytes(dest_path, data)


def normalize_station_name(name: str) -> str:
    stripped = name.strip()
    if len(stripped) > 1 and stripped.endswith("站"):
        return stripped[:-1]
    return stripped


def load_rail_cache() -> dict:
    if os.path.exists(RAIL_CACHE_JSON):
        with open(RAIL_CACHE_JSON, "r", encoding="utf-8") as f:
            data = json.load(f)
        return {
            "stations": data.get("stations", {}),
            "timetables": data.get("timetables", {}),
            "segments": data.get("segments", {}),
        }
    return {"stations": {}, "timetables": {}, "segments": {}}


def save_rail_cache(cache: dict) -> None:
    atomic_write_json(RAIL_CACHE_JSON, cache)


def stitch_segments(segments: list[list[list[float]]]) -> list[list[float]]:
    path: list[list[float]] = []
    for segment in segments:
        if not segment:
            continue
        for point in segment:
            if (
                not path
                or abs(path[-1][0] - point[0]) > STITCH_DUPLICATE_EPSILON_DEG
                or abs(path[-1][1] - point[1]) > STITCH_DUPLICATE_EPSILON_DEG
            ):
                path.append(point)
    return path


class RailGraphRouter:
    """
    Fast local Dijkstra router over Rail-Globe railway topology (.cache/rail-globe/).
    Only initialized during --sync; default offline preprocess never loads or downloads it.
    """

    def __init__(self):
        self.graph: dict | None = None
        self.station_to_hub: dict[str, int] = {}
        self.station_coords: dict[str, list[float]] = {}
        self.node_coords: list[tuple[float, float]] = []
        self.adj_hsr: list[list[tuple[int, float, int]]] = []
        self.adj_train: list[list[tuple[int, float, int]]] = []
        self.shape_at: list[int] = []
        self._loaded = False

    def _load_stations(self, stations_path: str) -> None:
        with open(stations_path, "r", encoding="utf-8") as f:
            station_geojson = json.load(f)
        for feature in station_geojson.get("features", []):
            props = feature.get("properties") or {}
            geom = feature.get("geometry") or {}
            raw_name = (props.get("n") or "").strip()
            hub_id = props.get("g")
            coords = geom.get("coordinates")
            clean_name = normalize_station_name(raw_name)
            if clean_name and hub_id is not None:
                self.station_to_hub.setdefault(clean_name, int(hub_id))
                if raw_name:
                    self.station_to_hub.setdefault(raw_name, int(hub_id))
            if clean_name and isinstance(coords, list) and len(coords) >= 2:
                self.station_coords.setdefault(
                    clean_name, [round(float(coords[0]), 6), round(float(coords[1]), 6)]
                )

    def _load_graph(self, graph_path: str) -> tuple[int, int]:
        with open(graph_path, "r", encoding="utf-8") as f:
            graph = json.load(f)
        self.graph = graph

        nodes = graph["nodes"]
        edges = graph["edges"]
        lines = graph["lines"]
        speed_map = graph["speed"]
        transfer_min = float(graph.get("transferMin", 12))
        metro_min = float(graph.get("metroMin", 3))

        nodes_len = len(nodes) // 2
        edges_len = len(edges) // 5
        self.node_coords = [
            (nodes[i * 2] / COORD_SCALE_FACTOR, nodes[i * 2 + 1] / COORD_SCALE_FACTOR)
            for i in range(nodes_len)
        ]
        self.adj_hsr = [[] for _ in range(nodes_len)]
        self.adj_train = [[] for _ in range(nodes_len)]
        self.shape_at = [0] * (edges_len + 1)

        for i in range(edges_len):
            u = edges[i * 5]
            v = edges[i * 5 + 1]
            edge_class = lines[edges[i * 5 + 2]][1]
            dist_m = edges[i * 5 + 3]
            shape_cnt = edges[i * 5 + 4]
            self.shape_at[i + 1] = self.shape_at[i] + shape_cnt

            if edge_class == "x":
                cost_hsr = transfer_min
                cost_train = transfer_min
            elif edge_class == "y":
                cost_hsr = metro_min
                cost_train = metro_min
            else:
                speed_kmh = float(speed_map.get(edge_class, 100))
                base_min = (dist_m / 1000.0 / max(1.0, speed_kmh)) * 60.0
                cost_hsr = base_min
                cost_train = (
                    base_min * HSR_PENALTY_FOR_CONVENTIONAL
                    if str(edge_class).startswith("hsr")
                    else base_min
                )

            self.adj_hsr[u].append((v, cost_hsr, i))
            self.adj_hsr[v].append((u, cost_hsr, i))
            self.adj_train[u].append((v, cost_train, i))
            self.adj_train[v].append((u, cost_train, i))

        return nodes_len, edges_len

    def ensure_loaded(self) -> bool:
        if self._loaded:
            return self.graph is not None
        self._loaded = True

        graph_path = os.path.join(RAIL_GLOBE_CACHE_DIR, "graph.json")
        stations_path = os.path.join(RAIL_GLOBE_CACHE_DIR, "stations.geojson")
        try:
            download_file_if_missing(RAIL_GLOBE_GRAPH_URL, graph_path)
            download_file_if_missing(RAIL_GLOBE_STATIONS_URL, stations_path)
        except Exception as exc:
            print(f"[Warn] Failed to download Rail-Globe topology: {exc}", file=sys.stderr, flush=True)
            return False

        started_at = time.time()
        self._load_stations(stations_path)
        nodes_len, edges_len = self._load_graph(graph_path)
        print(
            f"[Sync] RailGraphRouter ready in {time.time() - started_at:.2f}s "
            f"({nodes_len} nodes, {edges_len} edges, {len(self.station_to_hub)} stations).",
            flush=True,
        )
        return True

    def _get_edge_coords(self, edge_idx: int, start_node: int) -> list[list[float]]:
        assert self.graph is not None
        graph = self.graph
        u = graph["edges"][edge_idx * 5]
        v = graph["edges"][edge_idx * 5 + 1]
        x = graph["nodes"][u * 2]
        y = graph["nodes"][u * 2 + 1]
        pts = [[round(x / COORD_SCALE_FACTOR, 5), round(y / COORD_SCALE_FACTOR, 5)]]

        shapes = graph["shapes"]
        for k in range(self.shape_at[edge_idx], self.shape_at[edge_idx + 1]):
            x += shapes[k * 2]
            y += shapes[k * 2 + 1]
            pts.append([round(x / COORD_SCALE_FACTOR, 5), round(y / COORD_SCALE_FACTOR, 5)])

        pts.append([
            round(graph["nodes"][v * 2] / COORD_SCALE_FACTOR, 5),
            round(graph["nodes"][v * 2 + 1] / COORD_SCALE_FACTOR, 5),
        ])
        return pts if start_node == u else pts[::-1]

    def _resolve_hub(self, name: str, coord: list[float]) -> int | None:
        clean_name = normalize_station_name(name)
        if clean_name in self.station_to_hub:
            return self.station_to_hub[clean_name]
        if name in self.station_to_hub:
            return self.station_to_hub[name]

        lng, lat = coord[0], coord[1]
        best_idx = None
        best_km = MAX_HUB_SNAP_DISTANCE_KM
        for idx, (nx, ny) in enumerate(self.node_coords):
            if abs(nx - lng) > HUB_BBOX_MARGIN_DEG or abs(ny - lat) > HUB_BBOX_MARGIN_DEG:
                continue
            dist_km = haversine_km(lng, lat, nx, ny)
            if dist_km < best_km:
                best_km = dist_km
                best_idx = idx
        return best_idx

    def _run_dijkstra(
        self, start_hub: int, end_hub: int, *, is_hsr: bool
    ) -> list[tuple[int, int, int]] | None:
        adjacency = self.adj_hsr if is_hsr else self.adj_train
        pq = [(0.0, start_hub)]
        dist = {start_hub: 0.0}
        prev: dict[int, int] = {}
        edge_used: dict[int, int] = {}

        while pq:
            curr_cost, curr = heapq.heappop(pq)
            if curr == end_hub:
                break
            if curr_cost > dist[curr]:
                continue
            for nxt, edge_cost, edge_idx in adjacency[curr]:
                next_cost = curr_cost + edge_cost
                if nxt not in dist or next_cost < dist[nxt]:
                    dist[nxt] = next_cost
                    prev[nxt] = curr
                    edge_used[nxt] = edge_idx
                    heapq.heappush(pq, (next_cost, nxt))

        if end_hub not in dist:
            return None

        edges: list[tuple[int, int, int]] = []
        curr = end_hub
        while curr in prev:
            edges.append((prev[curr], curr, edge_used[curr]))
            curr = prev[curr]
        edges.reverse()
        return edges

    def _reconstruct_track_coords(self, edges: list[tuple[int, int, int]]) -> list[list[float]]:
        assert self.graph is not None
        lines = self.graph["lines"]
        raw_edges = self.graph["edges"]
        coords: list[list[float]] = []
        for from_node, _to_node, edge_idx in edges:
            edge_class = lines[raw_edges[edge_idx * 5 + 2]][1]
            if edge_class in NON_TRACK_EDGE_CLASSES:
                continue
            for pt in self._get_edge_coords(edge_idx, from_node):
                if not coords or coords[-1] != pt:
                    coords.append(pt)
        return coords

    def _anchor_and_simplify_coords(
        self,
        coords: list[list[float]],
        start_coord: list[float],
        end_coord: list[float],
    ) -> list[list[float]] | None:
        if len(coords) < 2:
            return None

        p_start = [round(start_coord[0], 5), round(start_coord[1], 5)]
        p_end = [round(end_coord[0], 5), round(end_coord[1], 5)]
        if haversine_km(p_start[0], p_start[1], coords[0][0], coords[0][1]) > ENDPOINT_ANCHOR_THRESHOLD_KM:
            coords.insert(0, p_start)
        if haversine_km(p_end[0], p_end[1], coords[-1][0], coords[-1][1]) > ENDPOINT_ANCHOR_THRESHOLD_KM:
            coords.append(p_end)

        simplified = rdp_simplify(coords, epsilon=RDP_SIMPLIFY_EPSILON_DEG)
        straight_km = haversine_km(start_coord[0], start_coord[1], end_coord[0], end_coord[1])
        track_km = polyline_km(simplified)
        return simplified if is_plausible_rail_track(straight_km, track_km) else None

    def route_between(
        self,
        start_station: str,
        start_coord: list[float],
        end_station: str,
        end_coord: list[float],
        *,
        is_hsr: bool = True,
    ) -> list[list[float]] | None:
        if not self.ensure_loaded() or self.graph is None:
            return None

        start_hub = self._resolve_hub(start_station, start_coord)
        end_hub = self._resolve_hub(end_station, end_coord)
        if start_hub is None or end_hub is None or start_hub == end_hub:
            return None

        edges = self._run_dijkstra(start_hub, end_hub, is_hsr=is_hsr)
        if edges is None:
            return None

        coords = self._reconstruct_track_coords(edges)
        return self._anchor_and_simplify_coords(coords, start_coord, end_coord)


class SyncClient:
    def __init__(self, station_geo: dict, cache: dict, *, force_rail: bool = False):
        self.station_geo = station_geo
        self.cache = cache
        self.force_rail = force_rail
        self.versions: list[str] | None = None
        self.last_nominatim_ts = 0.0
        self._tt_mem_cache: dict[tuple[str, str], dict | None] = {}
        self.rail_graph = RailGraphRouter()

    def get_versions(self) -> list[str]:
        if self.versions is None:
            data = http_get_json(f"{RAILLOG_BASE}/versions", timeout=20, retries=1)
            self.versions = sorted(data or [])
            print(f"[Sync] Loaded {len(self.versions)} RailLog snapshot versions.", flush=True)
        return self.versions

    def candidate_versions(self, trip_date: str) -> list[str]:
        versions = self.get_versions()
        if not versions:
            return []
        target = trip_date.replace("-", ".")
        idx = max(0, bisect.bisect_right(versions, target) - 1)

        order = []
        seen = set()
        # Check closest +-6 snapshots around trip_date, then sparse historical anchors + latest.
        for offset in range(0, 7):
            for candidate_idx in (idx - offset, idx + offset):
                if 0 <= candidate_idx < len(versions):
                    ver = versions[candidate_idx]
                    if ver not in seen:
                        seen.add(ver)
                        order.append(ver)
        for ver in versions[-30::10]:
            if ver not in seen:
                seen.add(ver)
                order.append(ver)
        latest = versions[-1]
        if latest not in seen:
            order.append(latest)
        return order

    def fetch_timetable_raw(self, code: str, version: str) -> dict | None:
        key = (code, version)
        if key in self._tt_mem_cache:
            return self._tt_mem_cache[key]
        url = f"{RAILLOG_BASE}?{urllib.parse.urlencode({'trainNumber': code, 'version': version})}"
        try:
            data = http_get_json(url, timeout=8, retries=0)
        except Exception as exc:
            print(f"[Warn] RailLog fetch failed for {code}@{version}: {exc}", file=sys.stderr, flush=True)
            data = None
        self._tt_mem_cache[key] = data
        return data

    def fetch_between(self, from_st: str, to_st: str, version: str) -> list[dict]:
        url = f"{RAILLOG_BASE}/between?{urllib.parse.urlencode({'fromStation': from_st, 'toStation': to_st, 'version': version})}"
        try:
            data = http_get_json(url, timeout=15, retries=1)
            return data.get("trains", []) if isinstance(data, dict) else []
        except Exception as exc:
            print(
                f"[Warn] RailLog between lookup failed ({from_st}->{to_st}@{version}): {exc}",
                file=sys.stderr,
                flush=True,
            )
            return []

    def _query_nominatim_station(self, clean_name: str) -> list[float] | None:
        elapsed = time.time() - self.last_nominatim_ts
        if elapsed < NOMINATIM_MIN_INTERVAL_S:
            time.sleep(NOMINATIM_MIN_INTERVAL_S - elapsed)
        encoded_query = urllib.parse.quote(f"{clean_name}站")
        url = f"{NOMINATIM_URL}?q={encoded_query}&countrycodes=cn&format=json&limit=5"
        try:
            results = http_get_json(url, timeout=15, retries=1)
        except Exception as exc:
            print(f"[Warn] Nominatim lookup failed for {clean_name}: {exc}", file=sys.stderr, flush=True)
            return None
        finally:
            self.last_nominatim_ts = time.time()

        if not results:
            return None

        best = None
        for item in results:
            try:
                lat = float(item["lat"])
                lng = float(item["lon"])
            except (KeyError, ValueError, TypeError):
                continue
            if not (CHINA_LNG_MIN <= lng <= CHINA_LNG_MAX and CHINA_LAT_MIN <= lat <= CHINA_LAT_MAX):
                continue
            osm_class = item.get("class", "")
            osm_type = item.get("type", "")
            if osm_class == "railway" or osm_type in ("station", "halt", "train_station"):
                return [round(lng, 6), round(lat, 6)]
            if best is None:
                best = [round(lng, 6), round(lat, 6)]
        return best

    def resolve_station(self, name: str) -> list[float] | None:
        clean_name = normalize_station_name(name)
        for key in (name, clean_name):
            if key in self.cache["stations"]:
                return self.cache["stations"][key]

        if self.rail_graph.ensure_loaded():
            rg_coord = self.rail_graph.station_coords.get(clean_name) or self.rail_graph.station_coords.get(name)
            if rg_coord:
                self.cache["stations"][clean_name] = rg_coord
                return rg_coord

        for key in (name, clean_name):
            if key in self.station_geo:
                return [round(float(self.station_geo[key][0]), 6), round(float(self.station_geo[key][1]), 6)]

        best = self._query_nominatim_station(clean_name)
        if best:
            self.cache["stations"][clean_name] = best
            print(f"[Sync] Resolved station '{clean_name}' via OSM Nominatim -> {best}", flush=True)
        return best

    def _build_stop_entry(self, stop: dict, km_offset: float, *, keep_times: bool) -> dict:
        return {
            "name": normalize_station_name(stop.get("station_name", "")),
            "arr": (stop.get("arrive_time") or "") if keep_times else "",
            "dep": (stop.get("start_time") or "") if keep_times else "",
            "day": int(stop.get("arrive_day_diff") or 0) if keep_times else 0,
            "km": round(max(0.0, km_offset), 1),
        }

    def _slice_stops_forward(
        self, stops: list[dict], origin: str, dest: str, *, keep_times: bool = True
    ) -> list[dict] | None:
        names = [normalize_station_name(stop.get("station_name", "")) for stop in stops]
        if origin not in names or dest not in names:
            return None
        i_from = names.index(origin)
        try:
            i_to = names.index(dest, i_from + 1)
        except ValueError:
            return None
        sliced = stops[i_from : i_to + 1]
        base_km = float(sliced[0].get("mileage") or 0)
        return [
            self._build_stop_entry(stop, float(stop.get("mileage") or 0) - base_km, keep_times=keep_times)
            for stop in sliced
        ]

    def _slice_stops_reverse(self, stops: list[dict], origin: str, dest: str) -> list[dict] | None:
        names = [normalize_station_name(stop.get("station_name", "")) for stop in stops]
        if origin not in names or dest not in names:
            return None
        i_to = names.index(dest)
        try:
            i_from_rev = names.index(origin, i_to + 1)
        except ValueError:
            return None
        sliced = list(reversed(stops[i_to : i_from_rev + 1]))
        start_km = float(sliced[0].get("mileage") or 0)
        return [
            self._build_stop_entry(stop, start_km - float(stop.get("mileage") or 0), keep_times=False)
            for stop in sliced
        ]

    def _match_timetable_by_code(
        self, code: str, origin: str, dest: str, trip_date: str
    ) -> tuple[dict | None, dict | None]:
        reverse_candidate = None
        for ver in self.candidate_versions(trip_date):
            raw_timetable = self.fetch_timetable_raw(code, ver)
            if not raw_timetable or not raw_timetable.get("stops"):
                continue
            fwd = self._slice_stops_forward(raw_timetable["stops"], origin, dest, keep_times=True)
            if fwd:
                entry = {
                    "version": raw_timetable.get("version") or ver,
                    "trainCodes": raw_timetable.get("train_codes") or code,
                    "stops": fwd,
                }
                return entry, reverse_candidate
            if reverse_candidate is None:
                rev = self._slice_stops_reverse(raw_timetable["stops"], origin, dest)
                if rev:
                    reverse_candidate = {
                        "version": f"{raw_timetable.get('version') or ver} (反向车次参考)",
                        "trainCodes": raw_timetable.get("train_codes") or code,
                        "stops": rev,
                    }
        return None, reverse_candidate

    def _match_timetable_by_corridor(
        self, code: str, origin: str, dest: str, trip_date: str
    ) -> dict | None:
        all_versions = self.get_versions()
        if not all_versions:
            return None
        target = trip_date.replace("-", ".")
        idx = max(0, bisect.bisect_right(all_versions, target) - 1)
        corridor_vers = [all_versions[idx]]
        if all_versions[-1] != all_versions[idx]:
            corridor_vers.append(all_versions[-1])

        is_hsr = code.startswith(HSR_TRAIN_PREFIXES)
        for ver in corridor_vers:
            trains = self.fetch_between(origin, dest, ver)
            if not trains:
                continue
            trains_sorted = sorted(
                trains,
                key=lambda train: (
                    0 if ((train.get("train_no", "").startswith(HSR_TRAIN_PREFIXES)) == is_hsr) else 1,
                    float(train.get("mileage") or 99999),
                ),
            )
            for train in trains_sorted[:5]:
                ref_code = (train.get("train_no") or train.get("station_train_code") or "").split("/")[0].strip()
                if not ref_code:
                    continue
                raw_timetable = self.fetch_timetable_raw(ref_code, ver)
                if not raw_timetable or not raw_timetable.get("stops"):
                    continue
                sliced = self._slice_stops_forward(raw_timetable["stops"], origin, dest, keep_times=False)
                if sliced:
                    return {
                        "version": f"{ver} (走廊参考 {ref_code})",
                        "trainCodes": ref_code,
                        "stops": sliced,
                    }
        return None

    def resolve_timetable(self, code: str, origin: str, dest: str, trip_date: str) -> dict:
        key = f"{code}|{origin}|{dest}|{trip_date[:7]}"
        cached = self.cache["timetables"].get(key)
        if not self.force_rail and cached and cached.get("version"):
            return cached

        forward_match, reverse_candidate = self._match_timetable_by_code(code, origin, dest, trip_date)
        if forward_match:
            self.cache["timetables"][key] = forward_match
            print(
                f"[Sync] RailLog {code} ({origin}->{dest}) matched {forward_match['version']} "
                f"({len(forward_match['stops'])} stops)",
                flush=True,
            )
            return forward_match

        if reverse_candidate:
            self.cache["timetables"][key] = reverse_candidate
            print(
                f"[Sync] RailLog {code} ({origin}->{dest}) matched reverse {reverse_candidate['version']} "
                f"({len(reverse_candidate['stops'])} stops)",
                flush=True,
            )
            return reverse_candidate

        corridor_match = self._match_timetable_by_corridor(code, origin, dest, trip_date)
        if corridor_match:
            self.cache["timetables"][key] = corridor_match
            print(
                f"[Sync] RailLog {code} ({origin}->{dest}) corridor fallback -> "
                f"{corridor_match['trainCodes']}@{corridor_match['version']} ({len(corridor_match['stops'])} stops)",
                flush=True,
            )
            return corridor_match

        print(f"[Warn] RailLog could not match {code} ({origin}->{dest}); falling back to direct endpoints.", flush=True)
        return {
            "version": "",
            "trainCodes": code,
            "stops": [
                {"name": origin, "arr": "", "dep": "", "day": 0, "km": 0},
                {"name": dest, "arr": "", "dep": "", "day": 0, "km": 0},
            ],
        }

    def _route_via_brouter(
        self, start_station: str, start_coord: list[float], end_station: str, end_coord: list[float], straight_km: float
    ) -> list[list[float]] | None:
        lonlats = f"{start_coord[0]},{start_coord[1]}|{end_coord[0]},{end_coord[1]}"
        url = f"{BROUTER_URL}?lonlats={lonlats}&profile=rail&alternativeidx=0&format=geojson"
        try:
            geo = http_get_json(url, timeout=10, retries=0)
            if not geo or not geo.get("features"):
                return None
            raw_coords = geo["features"][0].get("geometry", {}).get("coordinates", [])
            parsed = [[round(float(p[0]), 5), round(float(p[1]), 5)] for p in raw_coords if len(p) >= 2]
            if len(parsed) >= 2 and is_plausible_rail_track(straight_km, polyline_km(parsed)):
                return rdp_simplify(parsed, epsilon=RDP_SIMPLIFY_EPSILON_DEG)
        except Exception as exc:
            print(
                f"[Warn] BRouter routing failed for {start_station}->{end_station}: {exc}",
                file=sys.stderr,
                flush=True,
            )
        return None

    def resolve_segment(
        self,
        start_station: str,
        start_coord: list[float],
        end_station: str,
        end_coord: list[float],
        *,
        is_hsr: bool = True,
    ) -> list[list[float]]:
        seg_key = f"{start_station}|{end_station}"
        rev_key = f"{end_station}|{start_station}"
        if not self.force_rail:
            cached = self.cache["segments"].get(seg_key)
            if cached and len(cached) > 2:
                return cached
            cached_rev = self.cache["segments"].get(rev_key)
            if cached_rev and len(cached_rev) > 2:
                rev = list(reversed(cached_rev))
                self.cache["segments"][seg_key] = rev
                return rev

        coords = self.rail_graph.route_between(
            start_station, start_coord, end_station, end_coord, is_hsr=is_hsr
        )
        straight_km = haversine_km(start_coord[0], start_coord[1], end_coord[0], end_coord[1])
        if not coords:
            coords = self._route_via_brouter(start_station, start_coord, end_station, end_coord, straight_km)

        if coords and len(coords) > 2:
            self.cache["segments"][seg_key] = coords
            return coords

        fallback = [[round(start_coord[0], 5), round(start_coord[1], 5)], [round(end_coord[0], 5), round(end_coord[1], 5)]]
        if straight_km < STRAIGHT_LINE_CACHE_MAX_KM:
            self.cache["segments"][seg_key] = fallback
        else:
            print(f"[Warn] Straight-line fallback for {start_station}->{end_station} ({straight_km:.1f}km)", flush=True)
        return fallback


def lookup_station_offline(name: str, station_geo: dict, cache: dict) -> list[float] | None:
    clean_name = normalize_station_name(name)
    for key in (name, clean_name):
        if key in cache.get("stations", {}):
            return cache["stations"][key]
    for key in (name, clean_name):
        if key in station_geo:
            return [round(float(station_geo[key][0]), 6), round(float(station_geo[key][1]), 6)]
    return None


def classify_trip_type(raw_type: str, code: str) -> str:
    trip_type = raw_type.strip().lower()
    if trip_type == "flight":
        return "FLIGHT"
    if trip_type in ("hsr", "intercity", "train", "rail"):
        upper_code = code.strip().upper()
        if upper_code.startswith(("C", "S")):
            return "INTERCITY"
        return "HSR" if upper_code.startswith(("G", "D")) else "TRAIN"
    raise ValueError(f"Unsupported trip type: {raw_type}")


def _load_reference_data() -> tuple[dict, dict, dict]:
    for required_path, hint in (
        (TRIPS_CSV, ""),
        (AIRPORTS_JSON, " Run scripts/build_airports.py first."),
        (STATION_GEO_JSON, ""),
    ):
        if not os.path.exists(required_path):
            raise FileNotFoundError(f"Missing {required_path}.{hint}")

    with open(AIRPORTS_JSON, "r", encoding="utf-8") as f:
        airports = json.load(f)
    with open(STATION_GEO_JSON, "r", encoding="utf-8") as f:
        station_geo = json.load(f)
    return airports, station_geo, load_rail_cache()


def _parse_optional_price(price_raw: str, row_num: int, code: str) -> float | None:
    if not price_raw:
        return None
    try:
        parsed_price = round(float(price_raw), 1)
        return parsed_price if parsed_price > 0 else None
    except ValueError:
        print(
            f"[Warn] Invalid price '{price_raw}' in row {row_num} ({code}); ignoring price.",
            file=sys.stderr,
            flush=True,
        )
        return None


def _record_location(
    locations_map: dict,
    loc_id: str,
    name: str,
    city: str,
    country: str,
    kind: str,
    coord: list[float],
) -> None:
    if loc_id not in locations_map:
        locations_map[loc_id] = {
            "id": loc_id,
            "name": name,
            "city": city,
            "country": country,
            "kind": kind,
            "coord": [round(coord[0], 5), round(coord[1], 5)],
            "visitCount": 0,
        }
    locations_map[loc_id]["visitCount"] += 1


def _attach_optional_trip_fields(
    item: dict, *, model: str, seat: str, depart_time: str, price_val: float | None
) -> dict:
    if model:
        item["model"] = model
    if seat:
        item["seat"] = seat
    if depart_time:
        item["departTime"] = depart_time
    if price_val is not None:
        item["price"] = price_val
    return item


def _build_flight_trip(
    *,
    trip_id: str,
    date_str: str,
    year: int,
    code: str,
    from_raw: str,
    to_raw: str,
    notes: str,
    row_num: int,
    airports: dict,
    locations_map: dict,
    model: str,
    seat: str,
    depart_time: str,
    price_val: float | None,
) -> dict:
    from_iata = from_raw.upper()
    to_iata = to_raw.upper()
    if from_iata not in airports:
        raise KeyError(f"Unknown origin airport IATA '{from_iata}' in row {row_num}")
    if to_iata not in airports:
        raise KeyError(f"Unknown destination airport IATA '{to_iata}' in row {row_num}")

    airport_from = airports[from_iata]
    airport_to = airports[to_iata]
    coord_from = [airport_from["lng"], airport_from["lat"]]
    coord_to = [airport_to["lng"], airport_to["lat"]]
    dist_km = round(haversine_km(coord_from[0], coord_from[1], coord_to[0], coord_to[1]), 1)

    _record_location(
        locations_map, from_iata, airport_from["n"], airport_from.get("c", ""), airport_from.get("cc", ""), "airport", coord_from
    )
    _record_location(
        locations_map, to_iata, airport_to["n"], airport_to.get("c", ""), airport_to.get("cc", ""), "airport", coord_to
    )

    item = {
        "id": trip_id,
        "date": date_str,
        "year": year,
        "type": "FLIGHT",
        "code": code,
        "fromId": from_iata,
        "fromName": airport_from["n"],
        "fromCoord": coord_from,
        "toId": to_iata,
        "toName": airport_to["n"],
        "toCoord": coord_to,
        "distanceKm": dist_km,
        "notes": notes,
    }
    return _attach_optional_trip_fields(item, model=model, seat=seat, depart_time=depart_time, price_val=price_val)


def _resolve_rail_stops(
    timetable: dict,
    code: str,
    origin_st: str,
    dest_st: str,
    *,
    station_geo: dict,
    cache: dict,
    sync_client: SyncClient | None,
) -> list[dict]:
    resolved_stops = []
    for stop in timetable["stops"]:
        st_name = normalize_station_name(stop["name"])
        coord = (
            sync_client.resolve_station(st_name)
            if sync_client
            else lookup_station_offline(st_name, station_geo, cache)
        )
        if coord:
            resolved_stops.append(
                {
                    "name": st_name,
                    "coord": [round(coord[0], 5), round(coord[1], 5)],
                    "arr": stop.get("arr", ""),
                    "dep": stop.get("dep", ""),
                    "day": int(stop.get("day", 0)),
                    "km": float(stop.get("km", 0)),
                }
            )
        else:
            print(f"[Warn] Missing coordinates for station '{st_name}' (train {code})", flush=True)

    if len(resolved_stops) < 2:
        raise RuntimeError(
            f"Insufficient station coordinates for rail trip {code} ({origin_st}->{dest_st}). "
            f"Run 'npm run data:sync' to resolve missing stations."
        )
    return resolved_stops


def _resolve_rail_segments(
    resolved_stops: list[dict],
    *,
    is_hsr: bool,
    cache: dict,
    sync_client: SyncClient | None,
) -> list[list[list[float]]]:
    segments: list[list[list[float]]] = []
    for i in range(len(resolved_stops) - 1):
        stop_from = resolved_stops[i]
        stop_to = resolved_stops[i + 1]
        if sync_client:
            seg = sync_client.resolve_segment(
                stop_from["name"], stop_from["coord"], stop_to["name"], stop_to["coord"], is_hsr=is_hsr
            )
        else:
            seg_key = f"{stop_from['name']}|{stop_to['name']}"
            rev_key = f"{stop_to['name']}|{stop_from['name']}"
            if seg_key in cache["segments"]:
                seg = cache["segments"][seg_key]
            elif rev_key in cache["segments"]:
                seg = list(reversed(cache["segments"][rev_key]))
            else:
                seg = [stop_from["coord"], stop_to["coord"]]
        segments.append(seg)
    return segments


def _estimate_rail_distance_km(resolved_stops: list[dict], path: list[list[float]]) -> float:
    official_km = resolved_stops[-1]["km"]
    if official_km > 0:
        return round(official_km, 1)
    if len(path) > 2:
        return round(polyline_km(path), 1)
    straight_km = haversine_km(
        resolved_stops[0]["coord"][0],
        resolved_stops[0]["coord"][1],
        resolved_stops[-1]["coord"][0],
        resolved_stops[-1]["coord"][1],
    )
    return round(straight_km * RAIL_STRAIGHT_DISTANCE_MULTIPLIER, 1)


def _build_rail_trip(
    *,
    trip_id: str,
    date_str: str,
    year: int,
    trip_type: str,
    code: str,
    from_raw: str,
    to_raw: str,
    notes: str,
    station_geo: dict,
    cache: dict,
    sync_client: SyncClient | None,
    locations_map: dict,
    model: str,
    seat: str,
    depart_time: str,
    price_val: float | None,
) -> dict:
    origin_st = normalize_station_name(from_raw)
    dest_st = normalize_station_name(to_raw)
    tt_key = f"{code}|{origin_st}|{dest_st}|{date_str[:7]}"

    if sync_client:
        timetable = sync_client.resolve_timetable(code, origin_st, dest_st, date_str)
    else:
        timetable = cache["timetables"].get(tt_key) or {
            "version": "",
            "trainCodes": code,
            "stops": [
                {"name": origin_st, "arr": "", "dep": "", "day": 0, "km": 0},
                {"name": dest_st, "arr": "", "dep": "", "day": 0, "km": 0},
            ],
        }

    resolved_stops = _resolve_rail_stops(
        timetable,
        code,
        origin_st,
        dest_st,
        station_geo=station_geo,
        cache=cache,
        sync_client=sync_client,
    )
    segments = _resolve_rail_segments(
        resolved_stops,
        is_hsr=trip_type in ("HSR", "INTERCITY"),
        cache=cache,
        sync_client=sync_client,
    )
    if sync_client:
        save_rail_cache(cache)

    path = stitch_segments(segments)
    dist_km = _estimate_rail_distance_km(resolved_stops, path)

    coord_from = resolved_stops[0]["coord"]
    coord_to = resolved_stops[-1]["coord"]
    _record_location(locations_map, origin_st, f"{origin_st}站", origin_st, "CN", "station", coord_from)
    _record_location(locations_map, dest_st, f"{dest_st}站", dest_st, "CN", "station", coord_to)

    item = {
        "id": trip_id,
        "date": date_str,
        "year": year,
        "type": trip_type,
        "code": code,
        "fromId": origin_st,
        "fromName": origin_st,
        "fromCoord": coord_from,
        "toId": dest_st,
        "toName": dest_st,
        "toCoord": coord_to,
        "distanceKm": dist_km,
        "notes": notes,
        "timetableVersion": timetable.get("version", ""),
        "stops": resolved_stops,
        "path": path,
    }
    return _attach_optional_trip_fields(item, model=model, seat=seat, depart_time=depart_time, price_val=price_val)


def _build_bundle_metadata(trips_out: list[dict], locations_map: dict) -> dict:
    flight_km = sum(trip["distanceKm"] for trip in trips_out if trip["type"] == "FLIGHT")
    hsr_km = sum(trip["distanceKm"] for trip in trips_out if trip["type"] == "HSR")
    intercity_km = sum(trip["distanceKm"] for trip in trips_out if trip["type"] == "INTERCITY")
    train_km = sum(trip["distanceKm"] for trip in trips_out if trip["type"] == "TRAIN")
    total_km = flight_km + hsr_km + intercity_km + train_km

    flight_price = round(sum(trip.get("price", 0.0) for trip in trips_out if trip["type"] == "FLIGHT"), 1)
    rail_price = round(sum(trip.get("price", 0.0) for trip in trips_out if trip["type"] != "FLIGHT"), 1)
    total_price = round(flight_price + rail_price, 1)

    return {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "totalKm": round(total_km, 1),
        "flightKm": round(flight_km, 1),
        "hsrKm": round(hsr_km, 1),
        "intercityKm": round(intercity_km, 1),
        "trainKm": round(train_km, 1),
        "totalCount": len(trips_out),
        "flightCount": sum(1 for trip in trips_out if trip["type"] == "FLIGHT"),
        "hsrCount": sum(1 for trip in trips_out if trip["type"] == "HSR"),
        "intercityCount": sum(1 for trip in trips_out if trip["type"] == "INTERCITY"),
        "trainCount": sum(1 for trip in trips_out if trip["type"] == "TRAIN"),
        "airportCount": sum(1 for loc in locations_map.values() if loc["kind"] == "airport"),
        "stationCount": sum(1 for loc in locations_map.values() if loc["kind"] == "station"),
        "earthLaps": round(total_km / EARTH_CIRCUMFERENCE_KM, 2),
        "totalPrice": total_price,
        "flightPrice": flight_price,
        "railPrice": rail_price,
        "years": sorted({trip["year"] for trip in trips_out}),
    }


def run(*, sync: bool = False, force_rail: bool = False) -> None:
    airports, station_geo, cache = _load_reference_data()
    sync_client = SyncClient(station_geo, cache, force_rail=force_rail) if sync else None

    trips_out: list[dict] = []
    locations_map: dict = {}

    with open(TRIPS_CSV, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for idx, row in enumerate(reader):
            date_str = (row.get("date") or "").strip()
            if not date_str:
                continue
            row_num = idx + 2
            code = (row.get("code") or "").strip().upper()
            from_raw = (row.get("from") or "").strip()
            to_raw = (row.get("to") or "").strip()
            notes = (row.get("notes") or "").strip()
            model = (row.get("model") or "").strip()
            seat = (row.get("seat") or "").strip()
            depart_time = (row.get("depart_time") or "").strip()
            price_val = _parse_optional_price((row.get("price") or "").strip(), row_num, code)

            trip_type = classify_trip_type((row.get("type") or "").strip(), code)
            year = int(date_str[:4])
            trip_id = f"{date_str}_{code}_{idx}"

            if trip_type == "FLIGHT":
                item = _build_flight_trip(
                    trip_id=trip_id,
                    date_str=date_str,
                    year=year,
                    code=code,
                    from_raw=from_raw,
                    to_raw=to_raw,
                    notes=notes,
                    row_num=row_num,
                    airports=airports,
                    locations_map=locations_map,
                    model=model,
                    seat=seat,
                    depart_time=depart_time,
                    price_val=price_val,
                )
            else:
                item = _build_rail_trip(
                    trip_id=trip_id,
                    date_str=date_str,
                    year=year,
                    trip_type=trip_type,
                    code=code,
                    from_raw=from_raw,
                    to_raw=to_raw,
                    notes=notes,
                    station_geo=station_geo,
                    cache=cache,
                    sync_client=sync_client,
                    locations_map=locations_map,
                    model=model,
                    seat=seat,
                    depart_time=depart_time,
                    price_val=price_val,
                )
            trips_out.append(item)

    if sync:
        save_rail_cache(cache)
        print(
            f"[Sync] Saved rail_cache.json: {len(cache['stations'])} custom stations, "
            f"{len(cache['timetables'])} timetables, {len(cache['segments'])} segments.",
            flush=True,
        )

    metadata = _build_bundle_metadata(trips_out, locations_map)
    bundle = {"metadata": metadata, "trips": trips_out}

    trips_written = write_json_if_changed(
        OUT_TRIPS_JSON, bundle, ignore_metadata_keys=("generatedAt",)
    )
    locs_written = write_json_if_changed(OUT_LOCATIONS_JSON, locations_map)

    trips_kb = os.path.getsize(OUT_TRIPS_JSON) / 1024
    locs_kb = os.path.getsize(OUT_LOCATIONS_JSON) / 1024
    trips_status = "updated" if trips_written else "unchanged"
    locs_status = "updated" if locs_written else "unchanged"
    print(
        f"[Build] Generated {len(trips_out)} trips ({metadata['flightCount']} flights, {metadata['hsrCount']} HSR, "
        f"{metadata['intercityCount']} intercity, {metadata['trainCount']} train), "
        f"{metadata['totalKm']:,.1f} km total ({metadata['earthLaps']} earth laps). "
        f"Outputs: trips.json={trips_kb:.1f}KB ({trips_status}), locations.json={locs_kb:.1f}KB ({locs_status})",
        flush=True,
    )


def main():
    parser = argparse.ArgumentParser(description="Preprocess travel trips data.")
    parser.add_argument("--sync", action="store_true", help="Sync RailLog timetables & real rail geometry online.")
    parser.add_argument("--force-rail", action="store_true", help="Force refresh cached rail entries when syncing.")
    args = parser.parse_args()
    run(sync=args.sync, force_rail=args.force_rail)


if __name__ == "__main__":
    main()
