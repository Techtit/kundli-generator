// Global variables
let currentKundliData = null;

// Zodiac sign colors
const SIGN_COLORS = {
    'Aries': '#FF6B6B',
    'Taurus': '#4ECDC4',
    'Gemini': '#45B7D1',
    'Cancer': '#96CEB4',
    'Leo': '#FECA57',
    'Virgo': '#48CAE4',
    'Libra': '#FF9FF3',
    'Scorpio': '#54A0FF',
    'Sagittarius': '#5F27CD',
    'Capricorn': '#00D2D3',
    'Aquarius': '#FF9F43',
    'Pisces': '#A55EEA'
};

// Planet symbols
const PLANET_SYMBOLS = {
    'Sun': '☉',
    'Moon': '☽',
    'Mars': '♂',
    'Mercury': '☿',
    'Jupiter': '♃',
    'Venus': '♀',
    'Saturn': '♄',
    'Rahu': '☊',
    'Ketu': '☋'
};

// DOM Elements
const inputSection = document.getElementById('inputSection');
const loadingSection = document.getElementById('loadingSection');
const resultsSection = document.getElementById('resultsSection');
const errorSection = document.getElementById('errorSection');
const kundliForm = document.getElementById('kundliForm');

// Initialize the application
document.addEventListener('DOMContentLoaded', function() {
    setupEventListeners();
    setupLocationHelper();
    initTooltips();
});

function setupEventListeners() {
    kundliForm.addEventListener('submit', handleFormSubmit);
}

function setupLocationHelper() {
    // For new UX: automatically attempt geolocation once user focuses place field if lat/lon empty
    const placeInput = document.getElementById('place');
    const latInput = document.getElementById('latitude');
    const lonInput = document.getElementById('longitude');
    let attemptedGeo = false;
    placeInput.addEventListener('focus', () => {
        if (attemptedGeo) return;
        attemptedGeo = true;
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                pos => {
                    latInput.value = pos.coords.latitude.toFixed(6);
                    lonInput.value = pos.coords.longitude.toFixed(6);
                    reverseGeocode(pos.coords.latitude, pos.coords.longitude);
                },
                () => {/* ignore errors for silent UX */}
            );
        }
    });
}

async function reverseGeocode(lat, lon) {
    try {
        const response = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
        const data = await response.json();
        
        if (data.city && data.countryName) {
            document.getElementById('place').value = `${data.city}, ${data.countryName}`;
        } else if (data.locality && data.countryName) {
            document.getElementById('place').value = `${data.locality}, ${data.countryName}`;
        }
    } catch (error) {
        console.log('Reverse geocoding failed:', error);
    }
}

async function handleFormSubmit(event) {
    event.preventDefault();
    
    // Get form data
    const formData = new FormData(kundliForm);
    const data = {
        name: formData.get('name'),
        date: formData.get('date'),
        time: formData.get('time'),
        place: formData.get('place'),
        latitude: formData.get('latitude') ? parseFloat(formData.get('latitude')) : null,
        longitude: formData.get('longitude') ? parseFloat(formData.get('longitude')) : null,
        timezone: formData.get('timezone'),
        ayanamsa: formData.get('ayanamsa'),
        node_type: formData.get('node_type')
    };

    // If lat/lon missing try geocoding the place string
    if ((data.latitude === null || data.longitude === null) && data.place.trim()) {
        try {
            const geo = await forwardGeocode(data.place.trim());
            if (geo) {
                data.latitude = geo.lat;
                data.longitude = geo.lon;
                document.getElementById('latitude').value = geo.lat;
                document.getElementById('longitude').value = geo.lon;
            }
        } catch (e) {
            console.warn('Forward geocode failed', e);
        }
    }
    
    // Validate data
    if (!validateFormData(data)) {
        return;
    }
    
    // Show loading state
    showSection('loading');
    
    try {
        // Make API call
        const response = await fetch('/api/kundli/calculate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(data)
        });
        
        const result = await response.json();
        
        if (result.success) {
            currentKundliData = result;
            displayResults(result);
            showSection('results');
        } else {
            showError(result.error || 'Failed to calculate Kundli');
        }
        
    } catch (error) {
        console.error('Error:', error);
        showError('Network error. Please check your connection and try again.');
    }
}

function validateFormData(data) {
    if (!data.name.trim()) {
        alert('Please enter your name');
        return false;
    }
    
    if (!data.date) {
        alert('Please select your date of birth');
        return false;
    }
    
    if (!data.time) {
        alert('Please select your time of birth');
        return false;
    }
    
    if (!data.place.trim()) {
        alert('Please enter your place of birth');
        return false;
    }
    
    if (data.latitude === null || isNaN(data.latitude) || data.latitude < -90 || data.latitude > 90) {
        alert('Could not determine latitude. Please refine place.');
        return false;
    }
    if (data.longitude === null || isNaN(data.longitude) || data.longitude < -180 || data.longitude > 180) {
        alert('Could not determine longitude. Please refine place.');
        return false;
    }
    
    if (!data.timezone) {
        alert('Please select a timezone');
        return false;
    }
    
    return true;
}

function showSection(section) {
    // Hide all sections
    inputSection.style.display = 'none';
    loadingSection.style.display = 'none';
    resultsSection.style.display = 'none';
    errorSection.style.display = 'none';
    
    // Show selected section
    switch (section) {
        case 'input':
            inputSection.style.display = 'block';
            break;
        case 'loading':
            loadingSection.style.display = 'block';
            break;
        case 'results':
            resultsSection.style.display = 'block';
            break;
        case 'error':
            errorSection.style.display = 'block';
            break;
    }
}

function displayResults(data) {
    displayBirthSummary(data.birth_details);
    displayPlanetaryPositions(data.planets);
    displayHouseInformation(data.houses);
        displayNavamsa(data.navamsa);
        displayDashas(data.vimshottari);
    drawKundliChart(data);
    renderCharts(data);
}

    function displayNavamsa(navamsa) {
        const section = document.getElementById('navamsaSection');
        const grid = document.getElementById('navamsaGrid');
        if (!navamsa || !navamsa.planets) {
            section.style.display = 'none';
            return;
        }
        grid.innerHTML = '';
        Object.entries(navamsa.planets).forEach(([p, info]) => {
            const card = document.createElement('div');
            card.className = 'house-card';
            card.innerHTML = `<div class="house-name">${p}</div>
                <div class="house-position">Navamsa: ${info.navamsa_sign}</div>`;
            grid.appendChild(card);
        });
        if (navamsa.ascendant) {
            const card = document.createElement('div');
            card.className = 'house-card';
            card.innerHTML = `<div class="house-name">Ascendant</div>
                <div class="house-position">Navamsa: ${navamsa.ascendant.navamsa_sign}</div>`;
            grid.appendChild(card);
        }
        section.style.display = 'block';
    }

    function displayDashas(dashas) {
        const section = document.getElementById('dashaSection');
        const grid = document.getElementById('dashaGrid');
        if (!Array.isArray(dashas) || dashas.length === 0) {
            section.style.display = 'none';
            return;
        }
        grid.innerHTML = '';
        dashas.forEach(d => {
            const card = document.createElement('div');
            card.className = 'house-card';
            const start = new Date(d.start);
            const end = new Date(d.end);
            const intlOpts = { year: 'numeric', month: 'short', day: 'numeric' };
            card.innerHTML = `<div class="house-name" style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;">`+
                `<span>${d.lord} ${d.is_current ? '(Current)' : ''}</span>`+
                `<span style="font-size:0.8rem;">${start.toLocaleDateString(undefined,intlOpts)} → ${end.toLocaleDateString(undefined,intlOpts)}</span>`+
                `</div>`+
                `<div class="house-position">Years: ${d.years_total}${d.years_partial_remaining ? ' / rem ' + d.years_partial_remaining.toFixed(2) : ''}</div>`;
            if (d.antardashas) {
                const subWrap = document.createElement('div');
                subWrap.style.marginTop = '6px';
                subWrap.style.display = 'none';
                subWrap.className = 'antardasha-wrapper';
                subWrap.innerHTML = d.antardashas.map(a => {
                    const aStart = new Date(a.start).toLocaleDateString(undefined,{year:'2-digit',month:'numeric',day:'numeric'});
                    const aEnd = new Date(a.end).toLocaleDateString(undefined,{year:'2-digit',month:'numeric',day:'numeric'});
                    return `<div style="padding:2px 0;border-left:3px solid #ccc;margin:2px 0 2px 4px;padding-left:6px;font-size:0.7rem;">`+
                        `<strong>${a.lord}</strong> ${aStart} → ${aEnd}</div>`;
                }).join('');
                card.appendChild(subWrap);
                card.querySelector('.house-name').addEventListener('click', ()=>{
                    subWrap.style.display = subWrap.style.display === 'none' ? 'block' : 'none';
                });
            }
            grid.appendChild(card);
        });
        section.style.display = 'block';
    }

function displayBirthSummary(birthDetails) {
    const summaryDiv = document.getElementById('birthSummary');
    summaryDiv.innerHTML = `
        <h3>Birth Details</h3>
        <p><strong>Name:</strong> ${birthDetails.name}</p>
        <p><strong>Date:</strong> ${formatDate(birthDetails.date)}</p>
        <p><strong>Time:</strong> ${formatTime(birthDetails.time)}</p>
        <p><strong>Place:</strong> ${birthDetails.place}</p>
        <p><strong>Coordinates:</strong> ${birthDetails.latitude}°, ${birthDetails.longitude}°</p>
        <p><strong>Timezone:</strong> ${birthDetails.timezone}</p>
    `;
}

function displayPlanetaryPositions(planets) {
    const planetsGrid = document.getElementById('planetsGrid');
    planetsGrid.innerHTML = '';

    Object.entries(planets).forEach(([planetName, planetData]) => {
        if (planetData.error) {
            return; // Skip planets with errors
        }

        const planetCard = document.createElement('div');
        planetCard.className = 'planet-card';
        planetCard.innerHTML = `
            <div class="planet-name">
                ${PLANET_SYMBOLS[planetName] || ''} ${planetName}
            </div>
            <div class="planet-position">
                <span class="planet-sign">${planetData.sign}</span>
                ${planetData.degree_in_sign.toFixed(2)}°
            </div>
            <div class="planet-position">Nakshatra: ${planetData.nakshatra || '-'} (${planetData.pada || '-'} Pada)</div>
            <div class="planet-position">Lords: Sign ${planetData.sign_lord || '-'} | Nak ${planetData.nakshatra_lord || '-'}</div>
            <div class="planet-position">Retrograde: ${planetData.retrograde ? 'Yes' : 'No'} | House: ${planetData.house || '-'}</div>
        `;

        planetCard.style.borderLeftColor = SIGN_COLORS[planetData.sign] || '#667eea';

        planetsGrid.appendChild(planetCard);
    });
}

function displayHouseInformation(houses) {
    const housesGrid = document.getElementById('housesGrid');
    housesGrid.innerHTML = '';
    
    // Display houses 1-12
    for (let i = 1; i <= 12; i++) {
        const houseKey = `house_${i}`;
        const houseData = houses[houseKey];
        
        if (houseData && !houseData.error) {
            const houseCard = document.createElement('div');
            houseCard.className = 'house-card';
            houseCard.innerHTML = `
                <div class="house-name">${houseData.name}</div>
                <div class="house-position">
                    <span class="house-sign">${houseData.sign}</span>
                    ${houseData.degree_in_sign.toFixed(2)}°
                </div>
                <div class="house-position">
                    Cusp: ${houseData.cusp_longitude.toFixed(4)}°
                </div>
            `;
            
            // Add sign color
            houseCard.style.borderLeftColor = SIGN_COLORS[houseData.sign] || '#667eea';
            
            housesGrid.appendChild(houseCard);
        }
    }
}

function drawKundliChart(data) {
    const canvas = document.getElementById('kundliChart');
    const ctx = canvas.getContext('2d');
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const radius = Math.min(centerX, centerY) - 40;
    
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Draw outer circle
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI);
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    // Draw house divisions (12 houses)
    for (let i = 0; i < 12; i++) {
        const angle = (i * 30 - 90) * (Math.PI / 180); // Start from top (Aries)
        const x1 = centerX + (radius - 20) * Math.cos(angle);
        const y1 = centerY + (radius - 20) * Math.sin(angle);
        const x2 = centerX + radius * Math.cos(angle);
        const y2 = centerY + radius * Math.sin(angle);
        
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = '#ccc';
        ctx.lineWidth = 1;
        ctx.stroke();
    }
    
    // Draw zodiac signs
    const signs = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
                   'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
    
    for (let i = 0; i < 12; i++) {
        const angle = (i * 30 - 75) * (Math.PI / 180); // Center of each house
        const textRadius = radius - 10;
        const x = centerX + textRadius * Math.cos(angle);
        const y = centerY + textRadius * Math.sin(angle);
        
        ctx.fillStyle = SIGN_COLORS[signs[i]] || '#333';
        ctx.font = 'bold 12px Inter';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(signs[i].substring(0, 3), x, y);
    }
    
    // Draw planets
    Object.entries(data.planets).forEach(([planetName, planetData]) => {
        if (planetData.error) return;
        
        // Calculate position based on longitude
        const longitude = planetData.longitude;
        const angle = (longitude - 90) * (Math.PI / 180);
        const planetRadius = radius - 35;
        const x = centerX + planetRadius * Math.cos(angle);
        const y = centerY + planetRadius * Math.sin(angle);
        
        // Draw planet symbol
        ctx.fillStyle = '#333';
        ctx.font = 'bold 16px Inter';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(PLANET_SYMBOLS[planetName] || planetName.charAt(0), x, y);
        
        // Draw planet name
        ctx.font = '10px Inter';
        ctx.fillText(planetName, x, y + 15);
    });
    
    // Draw center point
    ctx.beginPath();
    ctx.arc(centerX, centerY, 3, 0, 2 * Math.PI);
    ctx.fillStyle = '#333';
    ctx.fill();
    
    // Add title
    ctx.fillStyle = '#333';
    ctx.font = 'bold 16px Inter';
    ctx.textAlign = 'center';
    ctx.fillText('Kundli Chart', centerX, 25);
}

// ======== Advanced Charts ========
function renderCharts(kundli){
    if(!kundli || !kundli.planets) return;
    drawWheelChart(kundli.planets, kundli.houses);
    drawNorthIndianChart(kundli.planets, kundli.houses);
}

function drawWheelChart(planets, houses){
    const canvas = document.getElementById('wheelChart');
    if(!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const cx = canvas.width/2, cy = canvas.height/2;
    const R = 190;
    ctx.save(); ctx.translate(cx,cy);
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0,0,R+5,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle = '#444';
    for(let i=0;i<12;i++){
        const ang = -Math.PI/2 + i*(Math.PI*2/12);
        ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(R*Math.cos(ang), R*Math.sin(ang)); ctx.stroke();
    }
    ctx.lineWidth=2; ctx.strokeStyle='#777'; ctx.beginPath(); ctx.arc(0,0,R,0,Math.PI*2); ctx.stroke(); ctx.lineWidth=1;
    const signs = ['Ar','Ta','Ge','Cn','Le','Vi','Li','Sc','Sg','Cp','Aq','Pi'];
    ctx.fillStyle='#bbb'; ctx.font='11px Inter, sans-serif';
    for(let i=0;i<12;i++){ const mid=-Math.PI/2+(i+0.5)*(Math.PI*2/12); ctx.fillText(signs[i], (R-22)*Math.cos(mid)-10, (R-22)*Math.sin(mid)+4); }
    const planetColors = { Sun:'#f6c21e', Moon:'#cfd7ff', Mars:'#ff5533', Mercury:'#61dafb', Jupiter:'#ffcc88', Venus:'#ff99c8', Saturn:'#c0a0ff', Rahu:'#9fffa0', Ketu:'#ff9faa' };
    const coords = {};
    Object.entries(planets).forEach(([name,p])=>{ if(!p || p.error) return; const lon=p.longitude*Math.PI/180; const ang=-Math.PI/2+lon; const r=R-40; const x=r*Math.cos(ang); const y=r*Math.sin(ang); coords[name]={x,y,lonDeg:p.longitude}; ctx.fillStyle=planetColors[name]||'#fff'; ctx.beginPath(); ctx.arc(x,y,7,0,Math.PI*2); ctx.fill(); ctx.fillStyle='#000'; ctx.font='9px Inter, sans-serif'; ctx.fillText(name[0], x-3, y+3); });
    // Aspects
    const aspects=[{deg:180,color:'#ff4444'},{deg:120,color:'#44ff99'},{deg:90,color:'#ffdd55'},{deg:60,color:'#66bbff'}];
    const orb=3; const names=Object.keys(coords);
    for(let i=0;i<names.length;i++) for(let j=i+1;j<names.length;j++){ const a=coords[names[i]], b=coords[names[j]]; let d=Math.abs(a.lonDeg-b.lonDeg); if(d>180) d=360-d; for(const asp of aspects){ if(Math.abs(d-asp.deg)<=orb){ ctx.strokeStyle=asp.color; ctx.globalAlpha=.7; ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke(); ctx.globalAlpha=1; break; } } }
    ctx.restore();
}

function drawNorthIndianChart(planets, houses){
    const container = document.getElementById('northIndianChart');
    if(!container) return;
    container.innerHTML='';
    const svgNS='http://www.w3.org/2000/svg';
    const size=340; const s2=size/2; const pad=4;
    const svg=document.createElementNS(svgNS,'svg'); svg.setAttribute('viewBox',`0 0 ${size} ${size}`);
    function line(x1,y1,x2,y2){ const l=document.createElementNS(svgNS,'line'); l.setAttribute('x1',x1); l.setAttribute('y1',y1); l.setAttribute('x2',x2); l.setAttribute('y2',y2); l.setAttribute('stroke','#666'); l.setAttribute('stroke-width','2'); svg.appendChild(l);}    
    // frame
    line(pad,pad,size-pad,pad); line(size-pad,pad,size-pad,size-pad); line(size-pad,size-pad,pad,size-pad); line(pad,size-pad,pad,pad);
    // diagonals to center
    line(pad,pad,s2,s2); line(size-pad,pad,s2,s2); line(size-pad,size-pad,s2,s2); line(pad,size-pad,s2,s2);
    // inner diamond
    line(pad,s2,s2,pad); line(s2,pad,size-pad,s2); line(size-pad,s2,s2,size-pad); line(s2,size-pad,pad,s2);
    // approximate house centers sequence
    const centers=[
        {h:1,x:size-pad-(size/8),y:s2}, {h:2,x:size-(size/4),y:size-(size/4)}, {h:3,x:s2,y:size-(size/8)}, {h:4,x:(size/4),y:size-(size/4)},
        {h:5,x:pad+(size/8),y:size-(size/3)}, {h:6,x:pad+(size/8),y:s2}, {h:7,x:pad+(size/8),y:(size/4)}, {h:8,x:(size/4),y:(size/4)},
        {h:9,x:s2,y:pad+(size/8)}, {h:10,x:size-(size/4),y:(size/4)}, {h:11,x:size-(size/6),y:(size/3)}, {h:12,x:size-(size/8),y:(s2-size/12)}
    ];
    const planetByHouse={};
    Object.entries(planets).forEach(([name,p])=>{ if(!p || p.error || p.house==null) return; (planetByHouse[p.house] ||= []).push(name); });
    centers.forEach(c=>{ const t=document.createElementNS(svgNS,'text'); t.setAttribute('x',c.x); t.setAttribute('y',c.y); t.setAttribute('class','ni-planet'); const content=planetByHouse[c.h]?planetByHouse[c.h].join(' '):c.h; t.textContent=content; svg.appendChild(t); });
    container.appendChild(svg);
}

function formatDate(dateStr) {
    const date = new Date(dateStr);
    return date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

function formatTime(timeStr) {
    const [hours, minutes] = timeStr.split(':');
    const hour12 = hours % 12 || 12;
    const ampm = hours >= 12 ? 'PM' : 'AM';
    return `${hour12}:${minutes} ${ampm}`;
}

function showError(message) {
    document.getElementById('errorMessage').textContent = message;
    showSection('error');
}

function showInputForm() {
    showSection('input');
}

function generateNew() {
    // Reset form and show input section
    kundliForm.reset();
    currentKundliData = null;
    showSection('input');
}

function initTooltips() {
    const badges = document.querySelectorAll('.info-badge');
    badges.forEach(badge => {
        badge.addEventListener('click', e => {
            const isOpen = badge.getAttribute('data-open') === 'true';
            document.querySelectorAll('.info-badge[data-open="true"]').forEach(b => b.setAttribute('data-open','false'));
            badge.setAttribute('data-open', isOpen ? 'false' : 'true');
            e.stopPropagation();
        });
    });
    document.addEventListener('click', () => {
        document.querySelectorAll('.info-badge[data-open="true"]').forEach(b => b.setAttribute('data-open','false'));
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            document.querySelectorAll('.info-badge[data-open="true"]').forEach(b => b.setAttribute('data-open','false'));
        }
    });
}

function downloadChart() {
    if (!currentKundliData) {
        alert('No chart data available to download');
        return;
    }
    
    const canvas = document.getElementById('kundliChart');
    const link = document.createElement('a');
    link.download = `${currentKundliData.birth_details.name}_kundli_chart.png`;
    link.href = canvas.toDataURL();
    link.click();
}

// Utility function to handle API errors
function handleApiError(error) {
    console.error('API Error:', error);
    if (error.message) {
        showError(error.message);
    } else {
        showError('An unexpected error occurred. Please try again.');
    }
}

// Forward geocoding using OpenStreetMap Nominatim (public endpoint) for prototype only
async function forwardGeocode(query) {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}`;
    const resp = await fetch(url, { headers: { 'Accept-Language': 'en', 'User-Agent': 'kundli-generator-demo' } });
    if (!resp.ok) return null;
    const results = await resp.json();
    if (!Array.isArray(results) || results.length === 0) return null;
    const best = results[0];
    return { lat: parseFloat(best.lat.toFixed ? best.lat : best.lat), lon: parseFloat(best.lon.toFixed ? best.lon : best.lon) };
}

