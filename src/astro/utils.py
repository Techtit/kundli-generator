from __future__ import annotations
import math
from datetime import datetime, timedelta
from typing import Dict, Any, List, Tuple
import pytz
from timezonefinder import TimezoneFinder
from functools import lru_cache
import swisseph as swe

from .config import (
    AYANAMSA_MAP, DEFAULT_AYANAMSA, DEFAULT_NODE_TYPE, NODE_TYPE_MAP,
    NAKSHATRA_NAMES, NAKSHATRA_LORDS, SIGN_LORDS, VIMSHOTTARI_DASHA_SEQUENCE
)

_tf = TimezoneFinder()

@lru_cache(maxsize=2048)
def _cached_timezone(lat_q: float, lon_q: float) -> str:
    """Internal cached lookup quantized to ~1km (2 decimal ~= 1.1km)."""
    try:
        tz = _tf.timezone_at(lat=lat_q, lng=lon_q)
        return tz or "UTC"
    except Exception:
        return "UTC"

def resolve_timezone(lat: float, lon: float, provided: str | None) -> str:
    if provided and provided.upper() != "AUTO":
        return provided
    # Quantize coordinates to reduce cache explosion
    lat_q = round(lat, 2)
    lon_q = round(lon, 2)
    return _cached_timezone(lat_q, lon_q)

def parse_local_datetime(date_str: str, time_str: str, tz_name: str) -> Tuple[datetime, datetime]:
    dt_local_naive = datetime.strptime(f"{date_str} {time_str}", "%Y-%m-%d %H:%M")
    tz = pytz.timezone(tz_name)
    dt_local = tz.localize(dt_local_naive, is_dst=None)
    dt_utc = dt_local.astimezone(pytz.UTC)
    return dt_local, dt_utc

def julian_day_from_utc(dt_utc: datetime) -> float:
    hour_float = dt_utc.hour + dt_utc.minute/60.0 + dt_utc.second/3600.0 + dt_utc.microsecond/3_600_000_000.0
    return swe.julday(dt_utc.year, dt_utc.month, dt_utc.day, hour_float)

def to_dms(deg: float) -> Dict[str, int | float | str]:
    d = int(math.floor(deg))
    rem = (deg - d) * 60
    m = int(math.floor(rem))
    s = round((rem - m) * 60, 2)
    return {"deg": d, "min": m, "sec": s, "formatted": f"{d}°{m}'{s}"}

def compute_nakshatra(longitude: float) -> Dict[str, Any]:
    segment = 360 / 27
    idx = int(longitude / segment)
    span_in = longitude - idx * segment
    pada_size = segment / 4
    pada = int(span_in / pada_size) + 1
    return {
        "nakshatra_index": idx,
        "nakshatra": NAKSHATRA_NAMES[idx],
        "pada": pada,
        "lord": NAKSHATRA_LORDS[idx]
    }

def house_number(asc_long: float, planet_long: float) -> int:
    rel = (planet_long - asc_long + 360) % 360
    return int(rel // 30) + 1

def navamsa_sign(sign_index: int, degree_in_sign: float) -> int:
    base_map = {"movable": 0, "fixed": 1, "dual": 8}
    if sign_index % 3 == 0:
        base = base_map["movable"]
    elif sign_index % 3 == 1:
        base = base_map["fixed"]
    else:
        base = base_map["dual"]
    part_index = int(degree_in_sign / (30/9))
    return (base + part_index) % 12

def _compute_antardashas(maha_lord: str, start: datetime, end: datetime) -> List[Dict[str, Any]]:
    """Compute antardashas (sub-periods) within a single mahadasha using proportional years formula."""
    total_days = (end - start).total_seconds() / 86400.0
    years_map = dict(VIMSHOTTARI_DASHA_SEQUENCE)
    seq_lords = [d[0] for d in VIMSHOTTARI_DASHA_SEQUENCE]
    antas = []
    cursor = start
    for sub_lord in seq_lords:
        proportion = (years_map[sub_lord] / 120.0)  # relative to full 120 year cycle
        sub_days = total_days * proportion
        sub_end = cursor + timedelta(days=sub_days)
        antas.append({
            'lord': sub_lord,
            'start': cursor.isoformat(),
            'end': sub_end.isoformat(),
            'duration_days': round(sub_days, 4)
        })
        cursor = sub_end
    # Correct rounding drift: force last end to equal maha end
    if antas:
        antas[-1]['end'] = end.isoformat()
    return antas

def compute_vimshottari_dashas(moon_longitude: float, birth_local: datetime, limit: int = 12) -> List[Dict[str, Any]]:
    nak = compute_nakshatra(moon_longitude)
    start_lord = nak["lord"]
    seq_lords = [d[0] for d in VIMSHOTTARI_DASHA_SEQUENCE]
    years_map = dict(VIMSHOTTARI_DASHA_SEQUENCE)
    start_idx = seq_lords.index(start_lord)
    rotated = seq_lords[start_idx:] + seq_lords[:start_idx]
    segment = 360 / 27
    pos_in_nak = moon_longitude % segment
    fraction_elapsed = pos_in_nak / segment
    current_lord_years = years_map[start_lord]
    remaining_years = current_lord_years * (1 - fraction_elapsed)
    dashas = []
    cursor = birth_local
    end_current = cursor + timedelta(days=remaining_years * 365.2425)
    current_entry = {
        "lord": start_lord,
        "years_total": current_lord_years,
        "years_partial_remaining": round(remaining_years, 6),
        "fraction_elapsed": round(fraction_elapsed, 6),
        "start": cursor.isoformat(),
        "end": end_current.isoformat(),
        "duration_days": round((end_current - cursor).total_seconds()/86400.0, 4),
        "is_current": True
    }
    current_entry['antardashas'] = _compute_antardashas(start_lord, cursor, end_current)
    dashas.append(current_entry)
    cursor = end_current
    for idx, lord in enumerate(rotated[1:], start=1):
        if len(dashas) >= limit:
            break
        yrs = years_map[lord]
        end = cursor + timedelta(days=yrs * 365.2425)
        dashas.append({
            "lord": lord,
            "years_total": yrs,
            "start": cursor.isoformat(),
            "end": end.isoformat(),
            "duration_days": round((end - cursor).total_seconds()/86400.0, 4),
            "is_current": False
        })
        cursor = end
    return dashas

def planet_sign_lord(sign_index: int) -> str:
    return SIGN_LORDS[sign_index]
