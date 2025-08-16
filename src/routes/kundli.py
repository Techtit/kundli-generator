from flask import Blueprint, request, jsonify
import swisseph as swe
from datetime import datetime
import pytz
import math
from functools import lru_cache

# Attempt to import new astro utilities if present; fallback gracefully if missing
try:
    from src.astro.config import (
        AYANAMSA_MAP, DEFAULT_AYANAMSA, DEFAULT_NODE_TYPE, NODE_TYPE_MAP,
        NAKSHATRA_NAMES, NAKSHATRA_LORDS, SIGN_LORDS
    )
    from src.astro.utils import (
        resolve_timezone, parse_local_datetime, julian_day_from_utc, to_dms,
        compute_nakshatra, house_number, navamsa_sign, compute_vimshottari_dashas,
        planet_sign_lord
    )
    ASTRO_UTILS_AVAILABLE = True
except Exception:
    ASTRO_UTILS_AVAILABLE = False

kundli_bp = Blueprint('kundli', __name__)

# Vedic astrology constants
SIDEREAL_YEAR = 365.25636
AYANAMSA_LAHIRI = 1  # Lahiri ayanamsa
DEFAULT_AYANAMSA = 'lahiri'
DEFAULT_NODE_TYPE = 'mean'

# Planet constants from Swiss Ephemeris
PLANETS = {
    'Sun': swe.SUN,
    'Moon': swe.MOON,
    'Mars': swe.MARS,
    'Mercury': swe.MERCURY,
    'Jupiter': swe.JUPITER,
    'Venus': swe.VENUS,
    'Saturn': swe.SATURN,
    'Rahu': swe.MEAN_NODE,  # North Node
    'Ketu': swe.MEAN_NODE   # South Node (180 degrees from Rahu)
}

# Zodiac signs in Vedic astrology
ZODIAC_SIGNS = [
    'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
    'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
]

# Houses in Vedic astrology
HOUSE_NAMES = [
    '1st House (Lagna)', '2nd House (Dhana)', '3rd House (Sahaja)', 
    '4th House (Sukha)', '5th House (Putra)', '6th House (Ari)',
    '7th House (Kalatra)', '8th House (Ayur)', '9th House (Dharma)',
    '10th House (Karma)', '11th House (Labha)', '12th House (Vyaya)'
]

def get_julian_day(date_str, time_str, timezone_str, latitude=None, longitude=None):
    """Enhanced Julian Day with auto timezone if utilities present."""
    try:
        if ASTRO_UTILS_AVAILABLE and latitude is not None and longitude is not None:
            tz_name = resolve_timezone(float(latitude), float(longitude), timezone_str)
            dt_local, dt_utc = parse_local_datetime(date_str, time_str, tz_name)
            hour_float = dt_utc.hour + dt_utc.minute/60.0 + dt_utc.second/3600.0 + dt_utc.microsecond/3_600_000_000.0
            jd = swe.julday(dt_utc.year, dt_utc.month, dt_utc.day, hour_float)
            return jd, dt_local, dt_utc, tz_name
        else:
            date_obj = datetime.strptime(date_str, '%Y-%m-%d')
            time_obj = datetime.strptime(time_str, '%H:%M').time()
            dt = datetime.combine(date_obj.date(), time_obj)
            if timezone_str:
                tz = pytz.timezone(timezone_str)
                dt = tz.localize(dt)
                dt = dt.astimezone(pytz.UTC)
            hour_float = dt.hour + dt.minute/60.0 + dt.second/3600.0
            jd = swe.julday(dt.year, dt.month, dt.day, hour_float)
            return jd, dt, dt, timezone_str or 'UTC'
    except Exception as e:
        raise ValueError(f"Invalid date/time or timezone: {str(e)}")

@lru_cache(maxsize=512)
def get_ayanamsa(jd, ayanamsa_name: str = DEFAULT_AYANAMSA):
    if ASTRO_UTILS_AVAILABLE and 'AYANAMSA_MAP' in globals():
        swe.set_sid_mode(AYANAMSA_MAP.get(ayanamsa_name, AYANAMSA_MAP.get(DEFAULT_AYANAMSA, AYANAMSA_LAHIRI)))
    else:
        swe.set_sid_mode(AYANAMSA_LAHIRI)
    return swe.get_ayanamsa(jd)

@lru_cache(maxsize=1024)
def _cached_planet_positions(jd: float, ayanamsa_name: str):
    """Cache planetary positions independent of lat/lon (houses depend on location, planets don't)."""
    positions = {}
    ayanamsa = get_ayanamsa(jd, ayanamsa_name)
    flags = swe.FLG_SWIEPH | swe.FLG_SPEED
    try:
        rahu_pos, _ = swe.calc_ut(jd, swe.MEAN_NODE, flags)
    except Exception:
        rahu_pos = [float('nan'), 0, 0, 0]
    base_planets = ['Sun','Moon','Mars','Mercury','Jupiter','Venus','Saturn','Rahu']
    planet_ids = {
        'Sun': swe.SUN,
        'Moon': swe.MOON,
        'Mars': swe.MARS,
        'Mercury': swe.MERCURY,
        'Jupiter': swe.JUPITER,
        'Venus': swe.VENUS,
        'Saturn': swe.SATURN,
        'Rahu': swe.MEAN_NODE,
    }
    for name in base_planets:
        pid = planet_ids[name]
        try:
            if name == 'Rahu':
                pos = rahu_pos
            else:
                pos, _ = swe.calc_ut(jd, pid, flags)
            longitude_tropical = pos[0]
            sidereal_longitude = (longitude_tropical - ayanamsa) % 360
            sign_index = int(sidereal_longitude // 30)
            degree_in_sign = sidereal_longitude % 30
            formatted = f"{ZODIAC_SIGNS[sign_index]} {int(degree_in_sign)}°{int((degree_in_sign % 1)*60)}'"
            entry = {
                'longitude': round(sidereal_longitude, 6),
                'sign': ZODIAC_SIGNS[sign_index],
                'sign_index': sign_index,
                'degree_in_sign': round(degree_in_sign, 6),
                'formatted': formatted,
                'raw_speed': pos[3]
            }
            positions[name] = entry
        except Exception as e:
            positions[name] = {'error': str(e)}
    if 'Rahu' in positions and 'error' not in positions['Rahu']:
        ketu_long = (positions['Rahu']['longitude'] + 180) % 360
        sign_index = int(ketu_long // 30)
        deg_in_sign = ketu_long % 30
        formatted = f"{ZODIAC_SIGNS[sign_index]} {int(deg_in_sign)}°{int((deg_in_sign % 1)*60)}'"
        positions['Ketu'] = {
            'longitude': round(ketu_long, 6),
            'sign': ZODIAC_SIGNS[sign_index],
            'sign_index': sign_index,
            'degree_in_sign': round(deg_in_sign, 6),
            'formatted': formatted,
            'raw_speed': positions['Rahu'].get('raw_speed')
        }
    return positions

def calculate_planetary_positions(jd, lat, lon, ayanamsa_name: str):
    positions = {}
    base = _cached_planet_positions(jd, ayanamsa_name)
    for pname, pdata in base.items():
        if 'error' in pdata:
            positions[pname] = pdata
            continue
        entry = dict(pdata)
        if ASTRO_UTILS_AVAILABLE:
            dms = to_dms(entry['longitude'])
            nak = compute_nakshatra(entry['longitude'])
            entry.update({
                'dms': dms,
                'nakshatra': nak['nakshatra'],
                'nakshatra_index': nak['nakshatra_index'],
                'pada': nak['pada'],
                'nakshatra_lord': nak['lord'],
                'retrograde': (entry.get('raw_speed', 0) < 0),
                'sign_lord': planet_sign_lord(entry['sign_index'])
            })
        entry.pop('raw_speed', None)
        positions[pname] = entry
    return positions

def calculate_houses(jd, lat, lon, ayanamsa_name: str):
    try:
        ayanamsa = get_ayanamsa(jd, ayanamsa_name)
        houses, ascmc = swe.houses(jd, lat, lon, b'P')
        house_data = {}
        for i in range(12):
            sidereal_cusp = (houses[i] - ayanamsa) % 360
            sign_index = int(sidereal_cusp // 30)
            sign_degree = sidereal_cusp % 30
            formatted = f"{ZODIAC_SIGNS[sign_index]} {int(sign_degree)}°{int((sign_degree % 1) * 60)}'"
            entry = {
                'cusp_longitude': round(sidereal_cusp, 6),
                'sign': ZODIAC_SIGNS[sign_index],
                'sign_index': sign_index,
                'degree_in_sign': round(sign_degree, 6),
                'name': HOUSE_NAMES[i],
                'formatted': formatted
            }
            if ASTRO_UTILS_AVAILABLE:
                entry['dms'] = to_dms(sidereal_cusp)
            house_data[f'house_{i+1}'] = entry
        ascendant = (ascmc[0] - ayanamsa) % 360
        midheaven = (ascmc[1] - ayanamsa) % 360
        asc_sign_index = int(ascendant // 30)
        mc_sign_index = int(midheaven // 30)
        asc_entry = {
            'longitude': round(ascendant, 6),
            'sign': ZODIAC_SIGNS[asc_sign_index],
            'sign_index': asc_sign_index,
            'degree_in_sign': round(ascendant % 30, 6),
            'formatted': f"{ZODIAC_SIGNS[asc_sign_index]} {int(ascendant % 30)}°{int(((ascendant % 30) % 1) * 60)}'"
        }
        mc_entry = {
            'longitude': round(midheaven, 6),
            'sign': ZODIAC_SIGNS[mc_sign_index],
            'sign_index': mc_sign_index,
            'degree_in_sign': round(midheaven % 30, 6),
            'formatted': f"{ZODIAC_SIGNS[mc_sign_index]} {int(midheaven % 30)}°{int(((midheaven % 30) % 1) * 60)}'"
        }
        if ASTRO_UTILS_AVAILABLE:
            asc_entry['dms'] = to_dms(ascendant)
            mc_entry['dms'] = to_dms(midheaven)
        house_data['ascendant'] = asc_entry
        house_data['midheaven'] = mc_entry
        return house_data
    except Exception as e:
        return {'error': str(e)}

def _validation_error(message, field=None):
    return jsonify({'success': False, 'error': {'code': 'VALIDATION_ERROR', 'message': message, 'field': field}}), 400

@kundli_bp.route('/calculate', methods=['POST'])
def calculate_kundli():
    """Main endpoint to calculate enriched Kundli"""
    try:
        data = request.get_json() or {}
        for f in ['date', 'time', 'latitude', 'longitude']:
            if f not in data:
                return _validation_error(f'Missing required field: {f}', f)
        try:
            latitude = float(data['latitude'])
            longitude = float(data['longitude'])
        except ValueError:
            return _validation_error('Latitude/Longitude must be numeric')
        if not (-90 <= latitude <= 90):
            return _validation_error('Latitude out of range', 'latitude')
        if not (-180 <= longitude <= 180):
            return _validation_error('Longitude out of range', 'longitude')
        date_str = data['date']
        time_str = data['time']
        name = data.get('name', 'Unknown')
        place = data.get('place', 'Unknown')
        ayanamsa_name = data.get('ayanamsa', DEFAULT_AYANAMSA).lower()
        node_type = data.get('node_type', DEFAULT_NODE_TYPE).lower()
        timezone_input = data.get('timezone', 'AUTO')
        jd, dt_local, dt_utc, tz_resolved = get_julian_day(date_str, time_str, timezone_input, latitude, longitude)
        planets = calculate_planetary_positions(jd, latitude, longitude, ayanamsa_name)
        houses = calculate_houses(jd, latitude, longitude, ayanamsa_name)
        asc_long = houses.get('ascendant', {}).get('longitude')
        if asc_long is not None and ASTRO_UTILS_AVAILABLE:
            for pname, pdata in planets.items():
                if 'error' in pdata:
                    continue
                pdata['house'] = house_number(asc_long, pdata['longitude'])
        # Navamsa
        navamsa = {'planets': {}, 'ascendant': None}
        if asc_long is not None and ASTRO_UTILS_AVAILABLE:
            asc_sign_index = houses['ascendant']['sign_index']
            asc_deg_in_sign = houses['ascendant']['degree_in_sign']
            asc_nav_idx = navamsa_sign(asc_sign_index, asc_deg_in_sign)
            navamsa['ascendant'] = {'navamsa_sign': ZODIAC_SIGNS[asc_nav_idx], 'navamsa_sign_index': asc_nav_idx}
            for pname, pdata in planets.items():
                if 'error' in pdata:
                    continue
                nav_idx = navamsa_sign(pdata['sign_index'], pdata['degree_in_sign'])
                navamsa['planets'][pname] = {'navamsa_sign': ZODIAC_SIGNS[nav_idx], 'navamsa_sign_index': nav_idx}
        # Vimshottari dasha
        dashas = []
        if ASTRO_UTILS_AVAILABLE and 'Moon' in planets and 'error' not in planets['Moon']:
            dashas = compute_vimshottari_dashas(planets['Moon']['longitude'], dt_local)
        result = {
            'success': True,
            'version': '2.0',
            'birth_details': {
                'name': name,
                'date': date_str,
                'time': time_str,
                'place': place,
                'latitude': latitude,
                'longitude': longitude,
                'timezone_input': timezone_input,
                'timezone_resolved': tz_resolved,
                'datetime_local': dt_local.isoformat(),
                'datetime_utc': dt_utc.isoformat(),
                'julian_day': round(jd, 6)
            },
            'settings': {
                'ayanamsa': ayanamsa_name,
                'node_type': node_type
            },
            'ayanamsa_value': round(get_ayanamsa(jd, ayanamsa_name), 6),
            'planets': planets,
            'houses': houses,
            'navamsa': navamsa,
            'vimshottari': dashas
        }
        return jsonify(result)
    except ValueError as ve:
        return _validation_error(str(ve))
    except Exception as e:
        return jsonify({'success': False, 'error': {'code': 'INTERNAL_ERROR', 'message': str(e)}}), 500

@kundli_bp.route('/planets', methods=['GET'])
def get_planet_info():
    """Get information about planets used in Kundli"""
    return jsonify({
        'planets': list(PLANETS.keys()),
        'zodiac_signs': ZODIAC_SIGNS,
        'houses': HOUSE_NAMES
    })

@kundli_bp.route('/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    return jsonify({
        'status': 'healthy',
        'swiss_ephemeris_version': swe.version
    })

