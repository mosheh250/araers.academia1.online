import { useCallback, useState } from 'react';

const MESSAGES = {
  1: 'Location permission was denied. You can allow it in your browser settings, or enter the location manually below.',
  2: 'Your device could not determine its position. Move to an open area and try again, or enter the location manually.',
  3: 'Getting your location took too long. Try again, or enter the location manually.',
};

/** Wraps the browser Geolocation API. Never assumes GPS is available or accurate. */
export function useGeolocation() {
  const [state, setState] = useState({ loading: false, error: null, position: null });

  const request = useCallback(() => new Promise((resolve) => {
    if (!('geolocation' in navigator)) {
      const error = 'This device or browser does not support GPS location. Please enter the location manually.';
      setState({ loading: false, error, position: null });
      resolve(null);
      return;
    }
    if (!window.isSecureContext) {
      const error = 'GPS needs a secure (https) connection. Please enter the location manually.';
      setState({ loading: false, error, position: null });
      resolve(null);
      return;
    }
    setState((s) => ({ ...s, loading: true, error: null }));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const position = {
          latitude: Number(pos.coords.latitude.toFixed(7)),
          longitude: Number(pos.coords.longitude.toFixed(7)),
          accuracy: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
          at: new Date(pos.timestamp).toISOString(),
        };
        setState({ loading: false, error: null, position });
        resolve(position);
      },
      (err) => {
        setState({ loading: false, error: MESSAGES[err.code] || err.message, position: null });
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 },
    );
  }), []);

  return { ...state, request };
}
