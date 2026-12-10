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
    from _io_utils import atomic_write_bytes, atomic_write_json
except ImportError:
    from scripts._io_utils import atomic_write_bytes, atomic_write_json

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


def rdp_simplify(points: list[list[float]], epsilon: float = 0.0018) -> list[list[float]]:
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
    s = name.strip()
    if len(s) > 1 and s.endswith("站"):
        return s[:-1]
    return s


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
    for seg in segments:
        if not seg:
            continue
        for pt in seg:
            if not path or abs(path[-1][0] - pt[0]) > 1e-5 or abs(path[-1][1] - pt[1]) > 1e-5:
                path.append(pt)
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

    def ensure_loaded(self) -> bool:
        if self._loaded:
            return self.graph is not None
        self._loaded = True

        graph_path = os.path.join(RAIL_GLOBE_CACHE_DIR, "graph.json")
        stations_path = os.path.join(RAIL_GLOBE_CACHE_DIR, "stations.geojson")
        try:
            download_file_if_missing(RAIL_GLOBE_GRAPH_URL, graph_path)
            download_file_if_missing(RAIL_GLOBE_STATIONS_URL, stations_path)
        except Exception as e:
            print(f"[Warn] Failed to download Rail-Globe topology: {e}", flush=True)
            return False

        t0 = time.time()
        with open(stations_path, "r", encoding="utf-8") as f:
            st_data = json.load(f)
        for feat in st_data.get("features", []):
            props = feat.get("properties") or {}
            geom = feat.get("geometry") or {}
            raw_name = (props.get("n") or "").strip()
            gid = props.get("g")
            coords = geom.get("coordinates")
            clean = normalize_station_name(raw_name)
            if clean and gid is not None:
                self.station_to_hub.setdefault(clean, int(gid))
                if raw_name:
                    self.station_to_hub.setdefault(raw_name, int(gid))
            if clean and isinstance(coords, list) and len(coords) >= 2:
                self.station_coords.setdefault(clean, [round(float(coords[0]), 6), round(float(coords[1]), 6)])

        with open(graph_path, "r", encoding="utf-8") as f:
            g = json.load(f)
        self.graph = g

        nodes = g["nodes"]
        edges = g["edges"]
        lines = g["lines"]
        speed = g["speed"]
        transfer_min = float(g.get("transferMin", 12))
        metro_min = float(g.get("metroMin", 3))

        nodes_len = len(nodes) // 2
        edges_len = len(edges) // 5
        self.node_coords = [(nodes[i * 2] / 1e5, nodes[i * 2 + 1] / 1e5) for i in range(nodes_len)]
        self.adj_hsr = [[] for _ in range(nodes_len)]
        self.adj_train = [[] for _ in range(nodes_len)]
        self.shape_at = [0] * (edges_len + 1)

        for i in range(edges_len):
            u = edges[i * 5]
            v = edges[i * 5 + 1]
            cls = lines[edges[i * 5 + 2]][1]
            dist_m = edges[i * 5 + 3]
            shape_cnt = edges[i * 5 + 4]
            self.shape_at[i + 1] = self.shape_at[i] + shape_cnt

            if cls == "x":
                cost_hsr = transfer_min
                cost_train = transfer_min
            elif cls == "y":
                cost_hsr = metro_min
                cost_train = metro_min
            else:
                spd = float(speed.get(cls, 100))
                base_min = (dist_m / 1000.0 / max(1.0, spd)) * 60.0
                cost_hsr = base_min
                cost_train = base_min * 4.0 if str(cls).startswith("hsr") else base_min

            self.adj_hsr[u].append((v, cost_hsr, i))
            self.adj_hsr[v].append((u, cost_hsr, i))
            self.adj_train[u].append((v, cost_train, i))
            self.adj_train[v].append((u, cost_train, i))

        print(
            f"[Sync] RailGraphRouter ready in {time.time() - t0:.2f}s "
            f"({nodes_len} nodes, {edges_len} edges, {len(self.station_to_hub)} stations).",
            flush=True,
        )
        return True

    def _get_edge_coords(self, edge_idx: int, start_node: int) -> list[list[float]]:
        assert self.graph is not None
        g = self.graph
        u = g["edges"][edge_idx * 5]
        v = g["edges"][edge_idx * 5 + 1]
        x = g["nodes"][u * 2]
        y = g["nodes"][u * 2 + 1]
        pts = [[round(x / 1e5, 5), round(y / 1e5, 5)]]

        shapes = g["shapes"]
        for k in range(self.shape_at[edge_idx], self.shape_at[edge_idx + 1]):
            x += shapes[k * 2]
            y += shapes[k * 2 + 1]
            pts.append([round(x / 1e5, 5), round(y / 1e5, 5)])

        pts.append([round(g["nodes"][v * 2] / 1e5, 5), round(g["nodes"][v * 2 + 1] / 1e5, 5)])
        return pts if start_node == u else pts[::-1]

    def _resolve_hub(self, name: str, coord: list[float]) -> int | None:
        clean = normalize_station_name(name)
        if clean in self.station_to_hub:
            return self.station_to_hub[clean]
        if name in self.station_to_hub:
            return self.station_to_hub[name]

        # Nearest graph node within 12 km
        lng, lat = coord[0], coord[1]
        best_idx = None
        best_km = 12.0
        for idx, (nx, ny) in enumerate(self.node_coords):
            if abs(nx - lng) > 0.15 or abs(ny - lat) > 0.15:
                continue
            d = haversine_km(lng, lat, nx, ny)
            if d < best_km:
                best_km = d
                best_idx = idx
        return best_idx

    def route_between(
        self, s1: str, c1: list[float], s2: str, c2: list[float], is_hsr: bool = True
    ) -> list[list[float]] | None:
        if not self.ensure_loaded() or self.graph is None:
            return None

        u = self._resolve_hub(s1, c1)
        v = self._resolve_hub(s2, c2)
        if u is None or v is None or u == v:
            return None

        adj = self.adj_hsr if is_hsr else self.adj_train
        pq = [(0.0, u)]
        dist = {u: 0.0}
        prev: dict[int, int] = {}
        edge_used: dict[int, int] = {}

        while pq:
            d, curr = heapq.heappop(pq)
            if curr == v:
                break
            if d > dist[curr]:
                continue
            for nxt, cost, e_idx in adj[curr]:
                nd = d + cost
                if nxt not in dist or nd < dist[nxt]:
                    dist[nxt] = nd
                    prev[nxt] = curr
                    edge_used[nxt] = e_idx
                    heapq.heappush(pq, (nd, nxt))

        if v not in dist:
            return None

        edges = []
        curr = v
        while curr in prev:
            edges.append((prev[curr], curr, edge_used[curr]))
            curr = prev[curr]
        edges.reverse()

        lines = self.graph["lines"]
        raw_edges = self.graph["edges"]
        coords: list[list[float]] = []
        for a, _b, e_idx in edges:
            cls = lines[raw_edges[e_idx * 5 + 2]][1]
            if cls in ("x", "y", "w"):
                continue
            edge_pts = self._get_edge_coords(e_idx, a)
            for pt in edge_pts:
                if not coords or coords[-1] != pt:
                    coords.append(pt)

        if len(coords) < 2:
            return None

        # Anchor endpoints if slightly offset from station coordinate
        p_start = [round(c1[0], 5), round(c1[1], 5)]
        p_end = [round(c2[0], 5), round(c2[1], 5)]
        if haversine_km(p_start[0], p_start[1], coords[0][0], coords[0][1]) > 0.2:
            coords.insert(0, p_start)
        if haversine_km(p_end[0], p_end[1], coords[-1][0], coords[-1][1]) > 0.2:
            coords.append(p_end)

        simplified = rdp_simplify(coords, epsilon=0.0018)
        straight_km = haversine_km(c1[0], c1[1], c2[0], c2[1])
        track_km = polyline_km(simplified)
        if straight_km >= 1.0 and track_km > max(straight_km * 2.5, straight_km + 60.0):
            return None
        return simplified


class SyncClient:
    def __init__(self, station_geo: dict, cache: dict, force_rail: bool = False):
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
        idx = bisect.bisect_right(versions, target) - 1
        if idx < 0:
            idx = 0

        order = []
        seen = set()
        # Check closest ±6 snapshots around trip_date, then a few sparse historical anchors + latest
        for offset in range(0, 7):
            for candidate_idx in (idx - offset, idx + offset):
                if 0 <= candidate_idx < len(versions):
                    v = versions[candidate_idx]
                    if v not in seen:
                        seen.add(v)
                        order.append(v)
        for v in versions[-30::10]:
            if v not in seen:
                seen.add(v)
                order.append(v)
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

    def resolve_station(self, name: str) -> list[float] | None:
        clean = normalize_station_name(name)
        for key in (name, clean):
            if key in self.cache["stations"]:
                return self.cache["stations"][key]

        # Prefer Rail-Globe OSM railway station coordinates (exact WGS-84 snapped to rail graph)
        if self.rail_graph.ensure_loaded():
            rg_coord = self.rail_graph.station_coords.get(clean) or self.rail_graph.station_coords.get(name)
            if rg_coord:
                self.cache["stations"][clean] = rg_coord
                return rg_coord

        for key in (name, clean):
            if key in self.station_geo:
                return [round(float(self.station_geo[key][0]), 6), round(float(self.station_geo[key][1]), 6)]

        elapsed = time.time() - self.last_nominatim_ts
        if elapsed < 1.05:
            time.sleep(1.05 - elapsed)
        q = urllib.parse.quote(f"{clean}站")
        url = f"{NOMINATIM_URL}?q={q}&countrycodes=cn&format=json&limit=5"
        try:
            results = http_get_json(url, timeout=15, retries=1)
        except Exception as e:
            print(f"[Warn] Nominatim lookup failed for {clean}: {e}", flush=True)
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
            if not (73.0 <= lng <= 136.0 and 18.0 <= lat <= 54.5):
                continue
            cls = item.get("class", "")
            typ = item.get("type", "")
            if cls == "railway" or typ in ("station", "halt", "train_station"):
                best = [round(lng, 6), round(lat, 6)]
                break
            if best is None:
                best = [round(lng, 6), round(lat, 6)]

        if best:
            self.cache["stations"][clean] = best
            print(f"[Sync] Resolved station '{clean}' via OSM Nominatim -> {best}", flush=True)
        return best

    def _slice_stops(
        self, stops: list[dict], origin: str, dest: str, reverse: bool = False, keep_times: bool = True
    ) -> list[dict] | None:
        names = [normalize_station_name(s.get("station_name", "")) for s in stops]
        if origin not in names or dest not in names:
            return None
        if not reverse:
            i_from = names.index(origin)
            try:
                i_to = names.index(dest, i_from + 1)
            except ValueError:
                return None
            sliced = stops[i_from : i_to + 1]
            base_km = float(sliced[0].get("mileage") or 0)
            out = []
            for s in sliced:
                st_name = normalize_station_name(s.get("station_name", ""))
                mileage = float(s.get("mileage") or 0)
                out.append(
                    {
                        "name": st_name,
                        "arr": (s.get("arrive_time") or "") if keep_times else "",
                        "dep": (s.get("start_time") or "") if keep_times else "",
                        "day": int(s.get("arrive_day_diff") or 0) if keep_times else 0,
                        "km": round(max(0.0, mileage - base_km), 1),
                    }
                )
            return out
        else:
            i_to = names.index(dest)
            try:
                i_from_rev = names.index(origin, i_to + 1)
            except ValueError:
                return None
            sliced = list(reversed(stops[i_to : i_from_rev + 1]))
            start_km = float(sliced[0].get("mileage") or 0)
            out = []
            for s in sliced:
                st_name = normalize_station_name(s.get("station_name", ""))
                mileage = float(s.get("mileage") or 0)
                out.append(
                    {
                        "name": st_name,
                        "arr": "",
                        "dep": "",
                        "day": 0,
                        "km": round(max(0.0, start_km - mileage), 1),
                    }
                )
            return out

    def resolve_timetable(self, code: str, origin: str, dest: str, trip_date: str) -> dict:
        key = f"{code}|{origin}|{dest}|{trip_date[:7]}"
        cached = self.cache["timetables"].get(key)
        if not self.force_rail and cached and cached.get("version"):
            return cached

        versions = self.candidate_versions(trip_date)
        reverse_candidate = None

        # Tier 1: Forward exact trainNumber
        for ver in versions:
            data = self.fetch_timetable_raw(code, ver)
            if not data or not data.get("stops"):
                continue
            fwd = self._slice_stops(data["stops"], origin, dest, reverse=False, keep_times=True)
            if fwd:
                entry = {
                    "version": data.get("version") or ver,
                    "trainCodes": data.get("train_codes") or code,
                    "stops": fwd,
                }
                self.cache["timetables"][key] = entry
                print(
                    f"[Sync] RailLog {code} ({origin}->{dest}) matched {entry['version']} ({len(fwd)} stops)",
                    flush=True,
                )
                return entry
            if reverse_candidate is None:
                rev = self._slice_stops(data["stops"], origin, dest, reverse=True, keep_times=False)
                if rev:
                    reverse_candidate = {
                        "version": f"{data.get('version') or ver} (反向车次参考)",
                        "trainCodes": data.get("train_codes") or code,
                        "stops": rev,
                    }

        # Tier 2: Reverse exact trainNumber
        if reverse_candidate:
            self.cache["timetables"][key] = reverse_candidate
            print(
                f"[Sync] RailLog {code} ({origin}->{dest}) matched reverse {reverse_candidate['version']} "
                f"({len(reverse_candidate['stops'])} stops)",
                flush=True,
            )
            return reverse_candidate

        # Tier 3: Corridor /between fallback
        all_versions = self.get_versions()
        target = trip_date.replace("-", ".")
        idx = max(0, bisect.bisect_right(all_versions, target) - 1)
        corridor_vers = [all_versions[idx]]
        if all_versions[-1] != all_versions[idx]:
            corridor_vers.append(all_versions[-1])

        is_hsr = code.startswith(("G", "C", "D"))
        for ver in corridor_vers:
            trains = self.fetch_between(origin, dest, ver)
            if not trains:
                continue
            trains_sorted = sorted(
                trains,
                key=lambda tr: (
                    0 if ((tr.get("train_no", "").startswith(("G", "C", "D"))) == is_hsr) else 1,
                    float(tr.get("mileage") or 99999),
                ),
            )
            for tr in trains_sorted[:5]:
                ref_code = (tr.get("train_no") or tr.get("station_train_code") or "").split("/")[0].strip()
                if not ref_code:
                    continue
                data = self.fetch_timetable_raw(ref_code, ver)
                if not data or not data.get("stops"):
                    continue
                sliced = self._slice_stops(data["stops"], origin, dest, reverse=False, keep_times=False)
                if sliced:
                    entry = {
                        "version": f"{ver} (走廊参考 {ref_code})",
                        "trainCodes": ref_code,
                        "stops": sliced,
                    }
                    self.cache["timetables"][key] = entry
                    print(
                        f"[Sync] RailLog {code} ({origin}->{dest}) corridor fallback -> {ref_code}@{ver} ({len(sliced)} stops)",
                        flush=True,
                    )
                    return entry

        print(f"[Warn] RailLog could not match {code} ({origin}->{dest}); falling back to direct endpoints.", flush=True)
        return {
            "version": "",
            "trainCodes": code,
            "stops": [
                {"name": origin, "arr": "", "dep": "", "day": 0, "km": 0},
                {"name": dest, "arr": "", "dep": "", "day": 0, "km": 0},
            ],
        }

    def resolve_segment(
        self, s1: str, c1: list[float], s2: str, c2: list[float], is_hsr: bool = True
    ) -> list[list[float]]:
        seg_key = f"{s1}|{s2}"
        rev_key = f"{s2}|{s1}"
        if not self.force_rail:
            cached = self.cache["segments"].get(seg_key)
            if cached and len(cached) > 2:
                return cached
            cached_rev = self.cache["segments"].get(rev_key)
            if cached_rev and len(cached_rev) > 2:
                rev = list(reversed(cached_rev))
                self.cache["segments"][seg_key] = rev
                return rev

        # 1. Fast local Rail-Globe Dijkstra (~10ms per segment)
        coords = self.rail_graph.route_between(s1, c1, s2, c2, is_hsr=is_hsr)

        # 2. Single quick BRouter try only if outside Rail-Globe graph (e.g., overseas rail)
        straight_km = haversine_km(c1[0], c1[1], c2[0], c2[1])
        if not coords:
            lonlats = f"{c1[0]},{c1[1]}|{c2[0]},{c2[1]}"
            url = f"{BROUTER_URL}?lonlats={lonlats}&profile=rail&alternativeidx=0&format=geojson"
            try:
                geo = http_get_json(url, timeout=10, retries=0)
                if geo and geo.get("features"):
                    raw_coords = geo["features"][0].get("geometry", {}).get("coordinates", [])
                    parsed = [[round(float(p[0]), 5), round(float(p[1]), 5)] for p in raw_coords if len(p) >= 2]
                    if len(parsed) >= 2:
                        track_km = polyline_km(parsed)
                        if straight_km < 1.0 or track_km <= max(straight_km * 2.5, straight_km + 60.0):
                            coords = rdp_simplify(parsed, epsilon=0.0018)
            except Exception as exc:
                print(f"[Warn] BRouter routing failed for {s1}->{s2}: {exc}", file=sys.stderr, flush=True)
                coords = None

        if coords and len(coords) > 2:
            self.cache["segments"][seg_key] = coords
            return coords

        fallback = [[round(c1[0], 5), round(c1[1], 5)], [round(c2[0], 5), round(c2[1], 5)]]
        if straight_km < 15.0:
            self.cache["segments"][seg_key] = fallback
        else:
            print(f"[Warn] Straight-line fallback for {s1}->{s2} ({straight_km:.1f}km)", flush=True)
        return fallback


def lookup_station_offline(name: str, station_geo: dict, cache: dict) -> list[float] | None:
    clean = normalize_station_name(name)
    for key in (name, clean):
        if key in cache.get("stations", {}):
            return cache["stations"][key]
    for key in (name, clean):
        if key in station_geo:
            return [round(float(station_geo[key][0]), 6), round(float(station_geo[key][1]), 6)]
    return None


def classify_trip_type(raw_type: str, code: str) -> str:
    t = raw_type.strip().lower()
    if t == "flight":
        return "FLIGHT"
    if t in ("hsr", "intercity", "train", "rail"):
        c = code.strip().upper()
        if c.startswith(("C", "S")):
            return "INTERCITY"
        return "HSR" if c.startswith(("G", "D")) else "TRAIN"
    raise ValueError(f"Unsupported trip type: {raw_type}")


def run(sync: bool = False, force_rail: bool = False) -> None:
    if not os.path.exists(TRIPS_CSV):
        raise FileNotFoundError(f"Missing {TRIPS_CSV}")
    if not os.path.exists(AIRPORTS_JSON):
        raise FileNotFoundError(f"Missing {AIRPORTS_JSON}. Run scripts/build_airports.py first.")
    if not os.path.exists(STATION_GEO_JSON):
        raise FileNotFoundError(f"Missing {STATION_GEO_JSON}")

    with open(AIRPORTS_JSON, "r", encoding="utf-8") as f:
        airports = json.load(f)
    with open(STATION_GEO_JSON, "r", encoding="utf-8") as f:
        station_geo = json.load(f)
    cache = load_rail_cache()

    sync_client = SyncClient(station_geo, cache, force_rail=force_rail) if sync else None

    trips_out = []
    locations_map = {}

    def record_location(loc_id: str, name: str, city: str, country: str, kind: str, coord: list[float]):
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

    with open(TRIPS_CSV, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for idx, row in enumerate(reader):
            date_str = (row.get("date") or "").strip()
            if not date_str:
                continue
            raw_type = (row.get("type") or "").strip()
            code = (row.get("code") or "").strip().upper()
            from_raw = (row.get("from") or "").strip()
            to_raw = (row.get("to") or "").strip()
            notes = (row.get("notes") or "").strip()
            model = (row.get("model") or "").strip()
            seat = (row.get("seat") or "").strip()
            depart_time = (row.get("depart_time") or "").strip()
            price_raw = (row.get("price") or "").strip()
            price_val: float | None = None
            if price_raw:
                try:
                    parsed_p = round(float(price_raw), 1)
                    if parsed_p > 0:
                        price_val = parsed_p
                except ValueError:
                    print(
                        f"[Warn] Invalid price '{price_raw}' in row {idx + 2} ({code}); ignoring price.",
                        file=sys.stderr,
                        flush=True,
                    )

            trip_type = classify_trip_type(raw_type, code)
            year = int(date_str[:4])
            trip_id = f"{date_str}_{code}_{idx}"

            if trip_type == "FLIGHT":
                from_iata = from_raw.upper()
                to_iata = to_raw.upper()
                if from_iata not in airports:
                    raise KeyError(f"Unknown origin airport IATA '{from_iata}' in row {idx + 2}")
                if to_iata not in airports:
                    raise KeyError(f"Unknown destination airport IATA '{to_iata}' in row {idx + 2}")

                a_from = airports[from_iata]
                a_to = airports[to_iata]
                c_from = [a_from["lng"], a_from["lat"]]
                c_to = [a_to["lng"], a_to["lat"]]
                dist_km = round(haversine_km(c_from[0], c_from[1], c_to[0], c_to[1]), 1)

                record_location(from_iata, a_from["n"], a_from.get("c", ""), a_from.get("cc", ""), "airport", c_from)
                record_location(to_iata, a_to["n"], a_to.get("c", ""), a_to.get("cc", ""), "airport", c_to)

                item = {
                    "id": trip_id,
                    "date": date_str,
                    "year": year,
                    "type": "FLIGHT",
                    "code": code,
                    "fromId": from_iata,
                    "fromName": a_from["n"],
                    "fromCoord": c_from,
                    "toId": to_iata,
                    "toName": a_to["n"],
                    "toCoord": c_to,
                    "distanceKm": dist_km,
                    "notes": notes,
                }
                if model:
                    item["model"] = model
                if seat:
                    item["seat"] = seat
                if depart_time:
                    item["departTime"] = depart_time
                if price_val is not None:
                    item["price"] = price_val
                trips_out.append(item)
            else:
                origin_st = normalize_station_name(from_raw)
                dest_st = normalize_station_name(to_raw)
                tt_key = f"{code}|{origin_st}|{dest_st}|{date_str[:7]}"

                if sync_client:
                    tt = sync_client.resolve_timetable(code, origin_st, dest_st, date_str)
                else:
                    tt = cache["timetables"].get(tt_key) or {
                        "version": "",
                        "trainCodes": code,
                        "stops": [
                            {"name": origin_st, "arr": "", "dep": "", "day": 0, "km": 0},
                            {"name": dest_st, "arr": "", "dep": "", "day": 0, "km": 0},
                        ],
                    }

                resolved_stops = []
                for s in tt["stops"]:
                    st_name = normalize_station_name(s["name"])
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
                                "arr": s.get("arr", ""),
                                "dep": s.get("dep", ""),
                                "day": int(s.get("day", 0)),
                                "km": float(s.get("km", 0)),
                            }
                        )
                    else:
                        print(f"[Warn] Missing coordinates for station '{st_name}' (train {code})", flush=True)

                if len(resolved_stops) < 2:
                    raise RuntimeError(
                        f"Insufficient station coordinates for rail trip {code} ({origin_st}->{dest_st}). "
                        f"Run 'npm run data:sync' to resolve missing stations."
                    )

                segments = []
                is_hsr = trip_type in ("HSR", "INTERCITY")
                for i in range(len(resolved_stops) - 1):
                    s1 = resolved_stops[i]
                    s2 = resolved_stops[i + 1]
                    if sync_client:
                        seg = sync_client.resolve_segment(
                            s1["name"], s1["coord"], s2["name"], s2["coord"], is_hsr=is_hsr
                        )
                    else:
                        seg_key = f"{s1['name']}|{s2['name']}"
                        rev_key = f"{s2['name']}|{s1['name']}"
                        if seg_key in cache["segments"]:
                            seg = cache["segments"][seg_key]
                        elif rev_key in cache["segments"]:
                            seg = list(reversed(cache["segments"][rev_key]))
                        else:
                            seg = [s1["coord"], s2["coord"]]
                    segments.append(seg)

                if sync:
                    save_rail_cache(cache)

                path = stitch_segments(segments)
                official_km = resolved_stops[-1]["km"]
                if official_km > 0:
                    dist_km = round(official_km, 1)
                elif len(path) > 2:
                    dist_km = round(polyline_km(path), 1)
                else:
                    dist_km = round(
                        haversine_km(
                            resolved_stops[0]["coord"][0],
                            resolved_stops[0]["coord"][1],
                            resolved_stops[-1]["coord"][0],
                            resolved_stops[-1]["coord"][1],
                        )
                        * 1.15,
                        1,
                    )

                c_from = resolved_stops[0]["coord"]
                c_to = resolved_stops[-1]["coord"]
                record_location(origin_st, f"{origin_st}站", origin_st, "CN", "station", c_from)
                record_location(dest_st, f"{dest_st}站", dest_st, "CN", "station", c_to)

                item = {
                    "id": trip_id,
                    "date": date_str,
                    "year": year,
                    "type": trip_type,
                    "code": code,
                    "fromId": origin_st,
                    "fromName": origin_st,
                    "fromCoord": c_from,
                    "toId": dest_st,
                    "toName": dest_st,
                    "toCoord": c_to,
                    "distanceKm": dist_km,
                    "notes": notes,
                    "timetableVersion": tt.get("version", ""),
                    "stops": resolved_stops,
                    "path": path,
                }
                if model:
                    item["model"] = model
                if seat:
                    item["seat"] = seat
                if depart_time:
                    item["departTime"] = depart_time
                if price_val is not None:
                    item["price"] = price_val
                trips_out.append(item)

    if sync:
        save_rail_cache(cache)
        print(
            f"[Sync] Saved rail_cache.json: {len(cache['stations'])} custom stations, "
            f"{len(cache['timetables'])} timetables, {len(cache['segments'])} segments.",
            flush=True,
        )

    flight_km = sum(t["distanceKm"] for t in trips_out if t["type"] == "FLIGHT")
    hsr_km = sum(t["distanceKm"] for t in trips_out if t["type"] == "HSR")
    intercity_km = sum(t["distanceKm"] for t in trips_out if t["type"] == "INTERCITY")
    train_km = sum(t["distanceKm"] for t in trips_out if t["type"] == "TRAIN")
    total_km = flight_km + hsr_km + intercity_km + train_km
    flight_price = round(sum(t.get("price", 0.0) for t in trips_out if t["type"] == "FLIGHT"), 1)
    rail_price = round(sum(t.get("price", 0.0) for t in trips_out if t["type"] != "FLIGHT"), 1)
    total_price = round(flight_price + rail_price, 1)

    flight_count = sum(1 for t in trips_out if t["type"] == "FLIGHT")
    hsr_count = sum(1 for t in trips_out if t["type"] == "HSR")
    intercity_count = sum(1 for t in trips_out if t["type"] == "INTERCITY")
    train_count = sum(1 for t in trips_out if t["type"] == "TRAIN")

    airports_visited = sum(1 for v in locations_map.values() if v["kind"] == "airport")
    stations_visited = sum(1 for v in locations_map.values() if v["kind"] == "station")
    years = sorted({t["year"] for t in trips_out})

    bundle = {
        "metadata": {
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "totalKm": round(total_km, 1),
            "flightKm": round(flight_km, 1),
            "hsrKm": round(hsr_km, 1),
            "intercityKm": round(intercity_km, 1),
            "trainKm": round(train_km, 1),
            "totalCount": len(trips_out),
            "flightCount": flight_count,
            "hsrCount": hsr_count,
            "intercityCount": intercity_count,
            "trainCount": train_count,
            "airportCount": airports_visited,
            "stationCount": stations_visited,
            "earthLaps": round(total_km / EARTH_CIRCUMFERENCE_KM, 2),
            "totalPrice": total_price,
            "flightPrice": flight_price,
            "railPrice": rail_price,
            "years": years,
        },
        "trips": trips_out,
    }

    atomic_write_json(OUT_TRIPS_JSON, bundle)
    atomic_write_json(OUT_LOCATIONS_JSON, locations_map)

    trips_kb = os.path.getsize(OUT_TRIPS_JSON) / 1024
    locs_kb = os.path.getsize(OUT_LOCATIONS_JSON) / 1024
    print(
        f"[Build] Generated {len(trips_out)} trips ({flight_count} flights, {hsr_count} HSR, {intercity_count} intercity, {train_count} train), "
        f"{total_km:,.1f} km total ({bundle['metadata']['earthLaps']} earth laps). "
        f"Outputs: trips.json={trips_kb:.1f}KB, locations.json={locs_kb:.1f}KB",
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
