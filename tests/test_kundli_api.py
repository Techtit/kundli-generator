import json
from src.main import app

def test_kundli_basic():
    client = app.test_client()
    payload = {
        "name": "Test",
        "date": "1995-01-01",
        "time": "12:00",
        "place": "Delhi",
        "latitude": 28.6139,
        "longitude": 77.2090,
        "timezone": "UTC"
    }
    resp = client.post('/api/kundli/calculate', json=payload)
    assert resp.status_code == 200, resp.data
    data = resp.get_json()
    assert data['success'] is True
    assert 'planets' in data
    assert 'Moon' in data['planets']
    moon = data['planets']['Moon']
    assert 0 <= moon['longitude'] < 360
    assert 'nakshatra' in moon


def test_validation_missing_field():
    client = app.test_client()
    resp = client.post('/api/kundli/calculate', json={"date": "2000-01-01"})
    assert resp.status_code == 400
    data = resp.get_json()
    assert data['success'] is False
    assert data['error']['code'] == 'VALIDATION_ERROR'


def test_vimshottari_structure_and_order():
    client = app.test_client()
    payload = {
        "name": "Test",
        "date": "1990-06-15",
        "time": "08:30",
        "place": "Mumbai",
        "latitude": 19.0760,
        "longitude": 72.8777,
        "timezone": "UTC"
    }
    resp = client.post('/api/kundli/calculate', json=payload)
    assert resp.status_code == 200
    data = resp.get_json()
    dashas = data.get('vimshottari')
    assert isinstance(dashas, list) and len(dashas) > 0
    # First dasha must have is_current True and antardashas list of >= 9
    first = dashas[0]
    assert first.get('is_current') is True
    assert 'antardashas' in first and len(first['antardashas']) >= 9
    # Chronological non-overlapping
    prev_end = None
    for d in dashas:
        assert 'lord' in d and 'start' in d and 'end' in d
        start = d['start']
        end = d['end']
        assert start < end
        if prev_end:
            assert start >= prev_end
        prev_end = end


def test_navamsa_signs_present():
    client = app.test_client()
    payload = {
        "name": "NavTest",
        "date": "2000-12-01",
        "time": "05:15",
        "place": "Chennai",
        "latitude": 13.0827,
        "longitude": 80.2707,
        "timezone": "UTC"
    }
    resp = client.post('/api/kundli/calculate', json=payload)
    assert resp.status_code == 200
    data = resp.get_json()
    nav = data.get('navamsa')
    assert nav and 'planets' in nav
    # Each planet appearing in Rasi chart should have a navamsa sign
    for pname, pinfo in data['planets'].items():
        if 'error' in pinfo:
            continue
        assert pname in nav['planets']
        nav_p = nav['planets'][pname]
        assert 'navamsa_sign' in nav_p
