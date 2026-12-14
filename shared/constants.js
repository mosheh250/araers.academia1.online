// Shared constants used by both the React client and the Express server.
// Keep this file free of Node- or browser-specific APIs.

export const ROLES = Object.freeze({
  ADMIN: 'admin',
  RESPONDER: 'responder',
});

export const ACCIDENT_TYPES = [
  { value: 'vehicle', label: 'Vehicle accident' },
  { value: 'motorcycle', label: 'Motorcycle (boda boda) accident' },
  { value: 'bicycle', label: 'Bicycle accident' },
  { value: 'pedestrian', label: 'Pedestrian accident' },
  { value: 'multiple_vehicle', label: 'Multiple-vehicle accident' },
  { value: 'other', label: 'Other' },
];

export const INJURY_SEVERITIES = [
  { value: 'unknown', label: 'Unknown / not sure' },
  { value: 'none', label: 'No visible injuries' },
  { value: 'minor', label: 'Minor injuries' },
  { value: 'serious', label: 'Serious injuries' },
  { value: 'critical', label: 'Life-threatening / unconscious' },
  { value: 'fatal', label: 'Possible fatality' },
];

export const REPORTER_TYPES = [
  { value: 'victim', label: 'Victim' },
  { value: 'witness', label: 'Witness' },
  { value: 'other', label: 'Other' },
];

export const LOCATION_SOURCES = [
  { value: 'gps', label: 'GPS (device location)' },
  { value: 'map', label: 'Selected on map' },
  { value: 'manual', label: 'Entered manually' },
];

export const CONTACT_TYPES = [
  { value: 'hospital', label: 'Hospital / clinic' },
  { value: 'police', label: 'Police / traffic' },
  { value: 'ambulance', label: 'Ambulance service' },
  { value: 'other', label: 'Other designated contact' },
];

// Incident status workflow. Order matters for display.
export const INCIDENT_STATUSES = [
  { value: 'submitted', label: 'Submitted', tone: 'slate', description: 'Report received by RAERS.' },
  { value: 'under_review', label: 'Under Review', tone: 'amber', description: 'An administrator is reviewing the report.' },
  { value: 'notification_sent', label: 'Notification Sent', tone: 'amber', description: 'Designated contacts have been notified.' },
  { value: 'acknowledged', label: 'Acknowledged', tone: 'green', description: 'A designated contact has acknowledged the notification.' },
  { value: 'assigned', label: 'Assigned / Accepted', tone: 'blue', description: 'A contact has accepted or been assigned the incident.' },
  { value: 'in_progress', label: 'In Progress', tone: 'blue', description: 'Follow-up is recorded as in progress.' },
  { value: 'resolved', label: 'Resolved', tone: 'green', description: 'An authorised user recorded the incident as resolved.' },
  { value: 'closed', label: 'Closed', tone: 'slate', description: 'The incident record is closed.' },
];

export const STATUS_VALUES = INCIDENT_STATUSES.map((s) => s.value);

// Allowed transitions: from -> [to]. 'system' transitions are applied by the server only.
export const STATUS_TRANSITIONS = {
  submitted: ['under_review', 'notification_sent', 'acknowledged', 'closed'],
  under_review: ['notification_sent', 'acknowledged', 'assigned', 'closed'],
  notification_sent: ['under_review', 'acknowledged', 'assigned', 'closed'],
  acknowledged: ['assigned', 'in_progress', 'resolved', 'closed'],
  assigned: ['in_progress', 'resolved', 'closed'],
  in_progress: ['resolved', 'closed'],
  resolved: ['in_progress', 'closed'],
  closed: ['under_review'],
};

// Statuses a response contact may set manually (admins may set any allowed transition).
export const RESPONDER_SETTABLE_STATUSES = ['assigned', 'in_progress', 'resolved'];

// Statuses that require a comment when set.
export const STATUSES_REQUIRING_COMMENT = ['resolved', 'closed'];

export const NOTIFICATION_CHANNELS = [
  { value: 'in_app', label: 'In-app' },
  { value: 'email', label: 'Email' },
  { value: 'sms', label: 'SMS' },
];

// Attempt statuses. "sent" means accepted by the channel/provider, NOT confirmed delivery.
export const ATTEMPT_STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'sent', label: 'Sent (accepted by provider)' },
  { value: 'delivered', label: 'Delivered (confirmed)' },
  { value: 'failed', label: 'Failed' },
  { value: 'skipped', label: 'Skipped (channel not configured)' },
];

export const labelFor = (list, value) => list.find((i) => i.value === value)?.label ?? value ?? '—';
export const statusMeta = (value) => INCIDENT_STATUSES.find((s) => s.value === value) ?? { value, label: value, tone: 'slate' };

// Uganda districts (for suggestions only; free text is always accepted).
export const UGANDA_DISTRICTS = [
  'Abim', 'Adjumani', 'Agago', 'Alebtong', 'Amolatar', 'Amudat', 'Amuria', 'Amuru', 'Apac', 'Arua',
  'Budaka', 'Bududa', 'Bugiri', 'Bugweri', 'Buhweju', 'Buikwe', 'Bukedea', 'Bukomansimbi', 'Bukwo', 'Bulambuli',
  'Buliisa', 'Bundibugyo', 'Bunyangabu', 'Bushenyi', 'Busia', 'Butaleja', 'Butambala', 'Butebo', 'Buvuma', 'Buyende',
  'Dokolo', 'Gomba', 'Gulu', 'Hoima', 'Ibanda', 'Iganga', 'Isingiro', 'Jinja', 'Kaabong', 'Kabale',
  'Kabarole', 'Kaberamaido', 'Kagadi', 'Kakumiro', 'Kalaki', 'Kalangala', 'Kaliro', 'Kalungu', 'Kampala', 'Kamuli',
  'Kamwenge', 'Kanungu', 'Kapchorwa', 'Kapelebyong', 'Karenga', 'Kasese', 'Kasanda', 'Katakwi', 'Kayunga', 'Kazo',
  'Kibaale', 'Kiboga', 'Kibuku', 'Kikuube', 'Kiruhura', 'Kiryandongo', 'Kisoro', 'Kitagwenda', 'Kitgum', 'Koboko',
  'Kole', 'Kotido', 'Kumi', 'Kwania', 'Kween', 'Kyankwanzi', 'Kyegegwa', 'Kyenjojo', 'Kyotera', 'Lamwo',
  'Lira', 'Luuka', 'Luwero', 'Lwengo', 'Lyantonde', 'Madi-Okollo', 'Manafwa', 'Maracha', 'Masaka', 'Masindi',
  'Mayuge', 'Mbale', 'Mbarara', 'Mitooma', 'Mityana', 'Moroto', 'Moyo', 'Mpigi', 'Mubende', 'Mukono',
  'Nabilatuk', 'Nakapiripirit', 'Nakaseke', 'Nakasongola', 'Namayingo', 'Namisindwa', 'Namutumba', 'Napak', 'Nebbi', 'Ngora',
  'Ntoroko', 'Ntungamo', 'Nwoya', 'Obongi', 'Omoro', 'Otuke', 'Oyam', 'Pader', 'Pakwach', 'Pallisa',
  'Rakai', 'Rubanda', 'Rubirizi', 'Rukiga', 'Rukungiri', 'Rwampara', 'Sembabule', 'Serere', 'Sheema', 'Sironko',
  'Soroti', 'Terego', 'Tororo', 'Wakiso', 'Yumbe', 'Zombo',
];

// Default map centre: Kampala.
export const DEFAULT_MAP_CENTER = [0.3476, 32.5825];
