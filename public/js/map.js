document.addEventListener('DOMContentLoaded', () => {
  if (typeof L === 'undefined') return;

  // Single Listing Detail Map (approximate privacy area circle)
  const detailMapEl = document.getElementById('listingDetailMap');
  if (detailMapEl) {
    const lat = Number(detailMapEl.dataset.lat);
    const lng = Number(detailMapEl.dataset.lng);
    const title = detailMapEl.dataset.title || 'Approximate location';

    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const map = L.map(detailMapEl, { scrollWheelZoom: false }).setView([lat, lng], 13);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);

      // Privacy-preserving 750m radius circle instead of exposing exact street address
      L.circle([lat, lng], {
        color: '#d94e34',
        fillColor: '#d94e34',
        fillOpacity: 0.16,
        radius: 750,
      })
        .addTo(map)
        .bindPopup(`<strong>${title}</strong><br><small>Exact location shared after booking</small>`)
        .openPopup();
    }
  }

  // Multi-property Explore Map
  const exploreMapEl = document.getElementById('exploreListingsMap');
  const markersDataEl = document.getElementById('exploreMarkersData');
  if (exploreMapEl && markersDataEl) {
    let markers = [];
    try {
      markers = JSON.parse(markersDataEl.textContent || '[]');
    } catch (_e) {
      markers = [];
    }

    const map = L.map(exploreMapEl, { scrollWheelZoom: false }).setView([25, 10], 2);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const bounds = [];
    markers.forEach((m) => {
      if (!Number.isFinite(m.lat) || !Number.isFinite(m.lng)) return;
      bounds.push([m.lat, m.lng]);

      const popupDiv = document.createElement('div');
      popupDiv.style.minWidth = '180px';

      const titleEl = document.createElement('div');
      titleEl.className = 'fw-bold mb-1';
      titleEl.textContent = m.title;

      const locEl = document.createElement('div');
      locEl.className = 'text-muted small mb-2';
      locEl.textContent = `${m.city}, ${m.country}`;

      const linkEl = document.createElement('a');
      linkEl.href = `/listings/${m.id}`;
      linkEl.className = 'btn btn-sm btn-kove w-100';
      linkEl.textContent = `$${m.pricePerNight}/night · View`;

      popupDiv.appendChild(titleEl);
      popupDiv.appendChild(locEl);
      popupDiv.appendChild(linkEl);

      L.marker([m.lat, m.lng]).addTo(map).bindPopup(popupDiv);
    });

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
    }
  }

  // Interactive Coordinate Picker on Create/Edit Listing Forms
  const pickerMapEl = document.getElementById('listingPickerMap');
  const latInput = document.getElementById('listingLat');
  const lngInput = document.getElementById('listingLng');
  if (pickerMapEl && latInput && lngInput) {
    const initLat = Number(latInput.value) || 40.6333;
    const initLng = Number(lngInput.value) || 14.6029;
    const map = L.map(pickerMapEl).setView([initLat, initLng], 6);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const marker = L.marker([initLat, initLng], { draggable: true }).addTo(map);

    const updateInputs = (latlng) => {
      latInput.value = latlng.lat.toFixed(5);
      lngInput.value = latlng.lng.toFixed(5);
    };

    marker.on('dragend', () => updateInputs(marker.getLatLng()));
    map.on('click', (e) => {
      marker.setLatLng(e.latlng);
      updateInputs(e.latlng);
    });
  }
});

