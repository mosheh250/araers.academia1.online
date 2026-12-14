import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../services/api.js';

const DEFAULTS = {
  site_name: 'RAERS',
  pilot_notice: 'RAERS is an academic prototype running as a controlled pilot in Uganda.',
  emergency_numbers: 'Uganda Police: 999 or 112',
  contact_email: '',
  contact_phone: '',
  default_simulated: true,
  public_tracking_enabled: true,
};

const ConfigContext = createContext(DEFAULTS);

export function ConfigProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULTS);
  useEffect(() => {
    api.get('/public/config').then(({ data }) => setSettings({ ...DEFAULTS, ...data.settings })).catch(() => {});
  }, []);
  return <ConfigContext.Provider value={settings}>{children}</ConfigContext.Provider>;
}

export const usePublicConfig = () => useContext(ConfigContext);
