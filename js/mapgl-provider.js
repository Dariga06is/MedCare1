let sdk;
function loadSDK() {
    sdk ??= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://mapgl.2gis.com/api/js/v1';
        script.onload = () => window.mapgl ? resolve(window.mapgl) : reject(new Error('2GIS SDK'));
        script.onerror = () => reject(new Error('2GIS SDK'));
        document.head.append(script);
    });
    return sdk;
}

window.createMedCareMapProvider = function createMedCareMapProvider(container, fallback, toggle, status) {
    let map;
    let api;
    let enabled = false;
    let clinics = [];
    let markers = [];
    let userMarker;

    function draw(nextClinics) {
        clinics = nextClinics;
        if (!enabled) return;
        markers.forEach(marker => marker.destroy());
        markers = [];
        for (const clinic of clinics) {
            if (!clinic.hasCoordinates) continue;
            const marker = new api.Marker(map, { coordinates: [clinic.lng, clinic.lat] });
            marker.on('click', () => {
                status.replaceChildren(document.createTextNode(clinic.name + ' · '));
                const link = document.createElement('a');
                link.href = clinic.booking;
                link.textContent = 'Жазылу';
                status.append(link);
            });
            markers.push(marker);
        }
    }

    fetch('/api/map-config')
        .then(response => response.json())
        .then(({ key }) => {
            if (!key) return;
            toggle.hidden = false;
            toggle.onclick = async () => {
                if (enabled) {
                    enabled = false;
                    markers.forEach(marker => marker.destroy());
                    markers = [];
                    userMarker?.destroy();
                    userMarker = null;
                    map?.destroy();
                    map = null;
                    container.hidden = true;
                    fallback.hidden = false;
                    toggle.textContent = '2GIS картасы';
                    status.textContent = '';
                    return;
                }
                toggle.disabled = true;
                try {
                    api = await loadSDK();
                    container.hidden = false;
                    map = new api.Map(container, { key, center: [71.43, 51.145], zoom: 12 });
                    fallback.hidden = true;
                    enabled = true;
                    toggle.textContent = 'OpenStreetMap картасы';
                    draw(clinics);
                } catch {
                    container.hidden = true;
                    fallback.hidden = false;
                    status.textContent = '2GIS картасын ашу мүмкін болмады.';
                } finally {
                    toggle.disabled = false;
                }
            };
        })
        .catch(() => {});

    return {
        draw,
        focus(lat, lng, zoom, showPosition = false) {
            if (!enabled) return;
            map.setCenter([lng, lat]);
            map.setZoom(zoom);
            if (showPosition) {
                userMarker?.destroy();
                userMarker = new api.Marker(map, { coordinates: [lng, lat] });
            }
        },
    };
};
