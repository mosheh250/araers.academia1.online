import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, Marker, Popup, TileLayer, Circle, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { ExternalLink, Navigation, WifiOff } from 'lucide-react';
import { DEFAULT_MAP_CENTER, statusMeta, labelFor, ACCIDENT_TYPES } from '@shared/constants.js';
import { formatDateTime, navigationLinks } from '../utils/format.js';

// Bundle Leaflet's marker images (default icon URLs break under bundlers).
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow });

const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

function Tiles({ onError }) {
  return <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} eventHandlers={{ tileerror: onError }} />;
}

function Recenter({ position, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (position) map.setView(position, zoom ?? Math.max(map.getZoom(), 16), { animate: true });
  }, [position?.[0], position?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function ClickToSet({ onPick }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

function TileWarning({ show }) {
  if (!show) return null;
  return (
    <div className="absolute inset-x-2 bottom-2 z-[500] flex items-center gap-2 rounded-md bg-white/95 px-3 py-2 text-xs text-slate-700 shadow">
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden /> Map images could not load (weak or no internet). Coordinates and manual location entry still work.
    </div>
  );
}

/**
 * Interactive picker: tap the map or drag the marker to set/correct the accident position.
 */
export function LocationPicker({ lat, lng, accuracy, onChange, height = 300 }) {
  const [tileError, setTileError] = useState(false);
  const position = lat != null && lng != null ? [Number(lat), Number(lng)] : null;
  const markerHandlers = useMemo(() => ({
    dragend: (e) => {
      const p = e.target.getLatLng();
      onChange(p.lat, p.lng);
    },
  }), [onChange]);

  return (
    <div className="relative overflow-hidden rounded-lg border border-slate-300" style={{ height }}>
      <MapContainer center={position || DEFAULT_MAP_CENTER} zoom={position ? 16 : 12} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <Tiles onError={() => setTileError(true)} />
        <ClickToSet onPick={onChange} />
        {position && (
          <>
            <Marker position={position} draggable eventHandlers={markerHandlers} />
            {accuracy ? <Circle center={position} radius={Math.min(Number(accuracy), 2000)} pathOptions={{ color: '#2c4880', weight: 1, fillOpacity: 0.08 }} /> : null}
            <Recenter position={position} />
          </>
        )}
      </MapContainer>
      <TileWarning show={tileError} />
    </div>
  );
}

/** Static single-incident map with navigation links. */
export function IncidentLocationMap({ location, height = 280 }) {
  const [tileError, setTileError] = useState(false);
  if (location?.latitude == null) return null;
  const pos = [Number(location.latitude), Number(location.longitude)];
  const links = navigationLinks(pos[0], pos[1]);
  return (
    <div>
      <div className="relative overflow-hidden rounded-lg border border-slate-300" style={{ height }}>
        <MapContainer center={pos} zoom={16} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
          <Tiles onError={() => setTileError(true)} />
          <Marker position={pos}>
            <Popup>{location.landmark || location.road_name || 'Reported location'}</Popup>
          </Marker>
          {location.accuracy_m ? <Circle center={pos} radius={Math.min(Number(location.accuracy_m), 2000)} pathOptions={{ color: '#2c4880', weight: 1, fillOpacity: 0.08 }} /> : null}
        </MapContainer>
        <TileWarning show={tileError} />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <a className="btn-primary btn-sm" href={links.google} target="_blank" rel="noopener noreferrer">
          <Navigation className="h-4 w-4" aria-hidden /> Navigate (Google Maps)
        </a>
        <a className="btn-secondary btn-sm" href={links.osm} target="_blank" rel="noopener noreferrer">
          <ExternalLink className="h-4 w-4" aria-hidden /> OpenStreetMap
        </a>
        <a className="btn-secondary btn-sm sm:hidden" href={links.geo}>
          <ExternalLink className="h-4 w-4" aria-hidden /> Open in maps app
        </a>
      </div>
    </div>
  );
}

function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) map.setView(points[0], 14);
    else map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 15 });
  }, [JSON.stringify(points)]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Multi-incident map for dashboards. */
export function IncidentsMap({ incidents = [], linkBase, height = 420 }) {
  const [tileError, setTileError] = useState(false);
  const pts = incidents.filter((i) => i.latitude != null);
  const coords = pts.map((i) => [Number(i.latitude), Number(i.longitude)]);
  return (
    <div className="relative overflow-hidden rounded-lg border border-slate-300" style={{ height }}>
      <MapContainer center={DEFAULT_MAP_CENTER} zoom={7} style={{ height: '100%', width: '100%' }}>
        <Tiles onError={() => setTileError(true)} />
        <FitBounds points={coords} />
        {pts.map((i) => (
          <Marker key={i.id} position={[Number(i.latitude), Number(i.longitude)]}>
            <Popup>
              <div className="space-y-1 text-sm">
                <p className="font-semibold">{i.reference}{i.is_simulated ? ' (simulated)' : ''}</p>
                <p>{labelFor(ACCIDENT_TYPES, i.accident_type)}</p>
                <p>Status: {statusMeta(i.status).label}</p>
                <p>{[i.landmark, i.road_name, i.district].filter(Boolean).join(', ')}</p>
                <p className="text-xs text-slate-500">{formatDateTime(i.submitted_at)}</p>
                {linkBase && <Link to={`${linkBase}/${i.id}`} className="font-semibold">Open incident →</Link>}
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      <TileWarning show={tileError} />
      {!pts.length && (
        <div className="pointer-events-none absolute inset-0 z-[400] flex items-center justify-center">
          <p className="rounded-md bg-white/95 px-3 py-2 text-sm text-slate-700 shadow">No incidents with coordinates match the current filters.</p>
        </div>
      )}
    </div>
  );
}
