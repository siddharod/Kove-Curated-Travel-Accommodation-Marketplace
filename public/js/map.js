document.addEventListener('DOMContentLoaded', () => {
  if (typeof L === 'undefined') return;

  const tileModeMeta = document.querySelector('meta[name="map-tile-mode"]');
  const tileMode = tileModeMeta ? tileModeMeta.getAttribute('content') : 'carto';

  function getActiveTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function getProviderSpec(theme, isFallback = false) {
    if (isFallback) {
      return {
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        options: {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
        },
      };
    }

    if (tileMode === 'maptiler') {
      return {
        url: `/api/tiles/${theme}/{z}/{x}/{y}.png`,
        options: {
          maxZoom: 19,
          tileSize: 256,
          attribution:
            '&copy; <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
        },
      };
    }

    // Default production-friendly OpenStreetMap-derived CARTO Basemaps (Light Voyager / Dark Matter)
    const stylePath = theme === 'dark' ? 'dark_all' : 'rastertiles/voyager';
    return {
      url: `https://{s}.basemaps.cartocdn.com/${stylePath}/{z}/{x}/{y}{r}.png`,
      options: {
        subdomains: 'abcd',
        maxZoom: 20,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>',
      },
    };
  }

  function attachStatusBanner(container) {
    const banner = document.createElement('div');
    banner.className = 'kove-map-status';
    banner.innerHTML =
      '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span><span>Loading map tiles...</span>';
    container.appendChild(banner);
    return banner;
  }

  function mountThemedTileLayer(map, container) {
    const banner = attachStatusBanner(container);
    let activeLayer = null;
    let usingFallback = false;
    let errorCount = 0;
    let permanentlyFailed = false;

    function showLoading() {
      if (permanentlyFailed) return;
      banner.className = 'kove-map-status';
      banner.classList.remove('d-none');
      banner.innerHTML =
        '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span><span>Loading map...</span>';
    }

    function hideBanner() {
      if (!permanentlyFailed) {
        banner.classList.add('d-none');
      }
    }

    function showError(message) {
      permanentlyFailed = true;
      banner.className = 'kove-map-status is-error';
      banner.classList.remove('d-none');
      banner.innerHTML = `<i class="bi bi-exclamation-triangle-fill"></i><span>${message}</span>`;
    }

    function loadLayer(theme, fallback) {
      if (activeLayer) {
        map.removeLayer(activeLayer);
      }
      errorCount = 0;
      permanentlyFailed = false;
      const spec = getProviderSpec(theme, fallback);
      const layer = L.tileLayer(spec.url, spec.options);

      layer.on('loading', showLoading);
      layer.on('load', hideBanner);
      layer.on('tileerror', () => {
        errorCount += 1;
        // Stop retrying endlessly; switch once to OSM fallback or display clean fallback message
        if (errorCount >= 4 && !usingFallback) {
          usingFallback = true;
          loadLayer(theme, true);
        } else if (errorCount >= 4 && usingFallback) {
          if (activeLayer) {
            map.removeLayer(activeLayer);
            activeLayer = null;
          }
          showError('Map tiles are temporarily unavailable. Property pins remain active.');
        }
      });

      activeLayer = layer.addTo(map);
    }

    loadLayer(getActiveTheme(), false);

    window.addEventListener('kove:themechange', (ev) => {
      const nextTheme = ev.detail && ev.detail.resolved === 'dark' ? 'dark' : 'light';
      usingFallback = false;
      loadLayer(nextTheme, false);
    });
  }

  function bindResizeHandlers(map, collapseEl = null, onResizeFit = null) {
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        map.invalidateSize({ animate: false });
      }, 150);
    });

    if (collapseEl) {
      collapseEl.addEventListener('shown.bs.collapse', () => {
        map.invalidateSize({ animate: false });
        if (onResizeFit) onResizeFit();
      });
    }
  }

  // 1. Single Listing Detail Map (privacy-preserving 750m radius)
  const detailMapEl = document.getElementById('listingDetailMap');
  if (detailMapEl && detailMapEl.dataset.mapInitialized !== 'true') {
    detailMapEl.dataset.mapInitialized = 'true';
    const lat = Number(detailMapEl.dataset.lat);
    const lng = Number(detailMapEl.dataset.lng);
    const title = detailMapEl.dataset.title || 'Approximate location';

    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const map = L.map(detailMapEl, { scrollWheelZoom: false }).setView([lat, lng], 13);
      mountThemedTileLayer(map, detailMapEl);

      L.circle([lat, lng], {
        color: '#d94e34',
        fillColor: '#d94e34',
        fillOpacity: 0.16,
        radius: 750,
      })
        .addTo(map)
        .bindPopup(`<strong>${title}</strong><br><small>Exact address shared after booking</small>`)
        .openPopup();

      bindResizeHandlers(map);
    }
  }

  // 2. Multi-property Explore Map
  const exploreMapEl = document.getElementById('exploreListingsMap');
  const markersDataEl = document.getElementById('exploreMarkersData');
  const exploreWrapEl = document.getElementById('exploreMapWrap');
  if (exploreMapEl && markersDataEl && exploreMapEl.dataset.mapInitialized !== 'true') {
    exploreMapEl.dataset.mapInitialized = 'true';

    let markers = [];
    try {
      markers = JSON.parse(markersDataEl.textContent || '[]');
    } catch (_e) {
      markers = [];
    }

    const map = L.map(exploreMapEl, { scrollWheelZoom: false }).setView([25, 10], 2);
    mountThemedTileLayer(map, exploreMapEl);

    const bounds = [];
    markers.forEach((m) => {
      if (!Number.isFinite(m.lat) || !Number.isFinite(m.lng)) return;
      bounds.push([m.lat, m.lng]);

      const popupDiv = document.createElement('div');
      popupDiv.style.minWidth = '190px';

      const titleEl = document.createElement('div');
      titleEl.className = 'fw-bold mb-1';
      titleEl.textContent = m.title;

      const locEl = document.createElement('div');
      locEl.className = 'text-kove-muted small mb-2';
      locEl.textContent = `${m.city}, ${m.country}`;

      const linkEl = document.createElement('a');
      linkEl.href = `/listings/${m.id}`;
      linkEl.className = 'btn btn-sm btn-kove w-100';
      linkEl.textContent = `${m.displayPrice || `$${m.pricePerNight}`}/night · View stay`;

      popupDiv.appendChild(titleEl);
      popupDiv.appendChild(locEl);
      popupDiv.appendChild(linkEl);

      L.marker([m.lat, m.lng]).addTo(map).bindPopup(popupDiv);
    });

    const fitMarkersView = () => {
      if (bounds.length === 1) {
        map.setView(bounds[0], 12);
      } else if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
      }
    };

    fitMarkersView();
    bindResizeHandlers(map, exploreWrapEl, fitMarkersView);
  }

  // 3. Interactive Coordinate Picker on Create/Edit Listing Forms
  const pickerMapEl = document.getElementById('listingPickerMap');
  const latInput = document.getElementById('listingLat');
  const lngInput = document.getElementById('listingLng');
  if (pickerMapEl && latInput && lngInput && pickerMapEl.dataset.mapInitialized !== 'true') {
    pickerMapEl.dataset.mapInitialized = 'true';
    const initLat = Number(latInput.value) || 40.6333;
    const initLng = Number(lngInput.value) || 14.6029;
    const map = L.map(pickerMapEl).setView([initLat, initLng], 6);
    mountThemedTileLayer(map, pickerMapEl);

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

    bindResizeHandlers(map);
  }
});
