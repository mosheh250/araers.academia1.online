import { z } from 'zod';
import {
  ACCIDENT_TYPES, INJURY_SEVERITIES, REPORTER_TYPES, LOCATION_SOURCES, CONTACT_TYPES, STATUS_VALUES, ROLES,
} from '../../shared/constants.js';
import { normalizePhone } from '../utils/format.js';

const values = (list) => list.map((i) => i.value);

// Treat empty strings / null as "not provided".
const blank = (v) => (v === '' || v === null ? undefined : v);
const optStr = (max) => z.preprocess((v) => (typeof v === 'string' ? blank(v.trim()) : blank(v)), z.string().max(max).optional());
const reqStr = (min, max, label) =>
  z.preprocess((v) => (typeof v === 'string' ? v.trim() : v), z.string({ error: `${label} is required` }).min(min, `${label} is required`).max(max, `${label} is too long`));
const optInt = (min, max) => z.preprocess(blank, z.coerce.number().int().min(min).max(max).optional());
const optNum = (min, max) => z.preprocess(blank, z.coerce.number().min(min).max(max).optional());
const optBool = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : blank(v)), z.boolean().optional());

const phone = (label, required) => {
  const base = z.preprocess(
    (v) => (typeof v === 'string' ? blank(v.trim()) : blank(v)),
    required ? z.string({ error: `${label} is required` }) : z.string().optional(),
  );
  return base.transform((v, ctx) => {
    if (v === undefined) return undefined;
    const n = normalizePhone(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid phone number, e.g. 0772 123456 or +256772123456' });
      return z.NEVER;
    }
    return n;
  });
};

const optEmail = z.preprocess((v) => (typeof v === 'string' ? blank(v.trim().toLowerCase()) : blank(v)), z.email('Enter a valid email address').max(160).optional());

const dateStr = z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD').optional());
const timeStr = z.preprocess(blank, z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Use the format HH:MM').optional());

export const locationSchema = z
  .object({
    source: z.enum(values(LOCATION_SOURCES)).default('manual'),
    latitude: optNum(-90, 90),
    longitude: optNum(-180, 180),
    accuracy: optNum(0, 1_000_000),
    district: optStr(80),
    cityTown: optStr(120),
    roadName: optStr(160),
    landmark: optStr(200),
    directions: optStr(500),
    confirmed: optBool,
  })
  .superRefine((loc, ctx) => {
    const hasLat = loc.latitude !== undefined;
    const hasLng = loc.longitude !== undefined;
    if (hasLat !== hasLng) ctx.addIssue({ code: 'custom', path: ['latitude'], message: 'Both latitude and longitude are needed' });
    const hasCoords = hasLat && hasLng;
    const hasText = [loc.roadName, loc.landmark, loc.cityTown, loc.directions].some(Boolean);
    if (!hasCoords && !hasText) {
      ctx.addIssue({ code: 'custom', path: ['roadName'], message: 'Provide GPS coordinates, or at least a road, town, landmark or directions' });
    }
    if ((loc.source === 'gps' || loc.source === 'map') && !hasCoords) {
      ctx.addIssue({ code: 'custom', path: ['latitude'], message: 'GPS/map location requires coordinates' });
    }
  });

export const incidentCreateSchema = z
  .object({
    accidentDate: dateStr,
    accidentTime: timeStr,
    accidentType: z.enum(values(ACCIDENT_TYPES), { error: 'Select the type of accident' }),
    vehiclesInvolved: optInt(0, 200),
    estimatedVictims: optInt(0, 1000),
    injurySeverity: z.preprocess(blank, z.enum(values(INJURY_SEVERITIES)).default('unknown')),
    description: optStr(3000),
    additionalInfo: optStr(2000),
    reporter: z.object({
      name: reqStr(2, 120, 'Your name'),
      phone: phone('Phone number', true),
      email: optEmail,
      type: z.preprocess(blank, z.enum(values(REPORTER_TYPES)).default('witness')),
    }),
    location: locationSchema,
    isSimulated: optBool,
    website: z.string().max(0).optional(), // honeypot - must stay empty
  })
  .superRefine((d, ctx) => {
    if (d.accidentDate) {
      const tomorrow = new Date(Date.now() + 36 * 3600 * 1000).toISOString().slice(0, 10);
      if (d.accidentDate > tomorrow) ctx.addIssue({ code: 'custom', path: ['accidentDate'], message: 'Accident date cannot be in the future' });
      if (d.accidentDate < '2020-01-01') ctx.addIssue({ code: 'custom', path: ['accidentDate'], message: 'Accident date is too far in the past' });
    }
  });

export const trackSchema = z.object({
  reference: z.string().trim().toUpperCase().regex(/^RAERS-\d{4}-\d{6}$/, 'Reference format is RAERS-YYYY-NNNNNN'),
  phoneLast4: z.string().trim().regex(/^\d{4}$/, 'Enter the last 4 digits of the phone number used to report'),
});

export const loginSchema = z.object({
  email: z.preprocess((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v), z.email('Enter a valid email')),
  password: z.string().min(1, 'Password is required').max(200),
});

const password = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128)
  .regex(/[a-z]/, 'Password needs a lowercase letter')
  .regex(/[A-Z]/, 'Password needs an uppercase letter')
  .regex(/\d/, 'Password needs a number');

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: password,
});

export const userCreateSchema = z.object({
  fullName: reqStr(2, 120, 'Full name'),
  email: z.preprocess((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v), z.email('Enter a valid email').max(160)),
  phone: phone('Phone', false),
  role: z.enum([ROLES.ADMIN, ROLES.RESPONDER]),
  contactId: z.preprocess(blank, z.coerce.number().int().positive().optional()),
  password,
  isActive: optBool,
});

export const userUpdateSchema = z.object({
  fullName: reqStr(2, 120, 'Full name').optional(),
  email: z.preprocess((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v), z.email().max(160)).optional(),
  phone: phone('Phone', false),
  role: z.enum([ROLES.ADMIN, ROLES.RESPONDER]).optional(),
  contactId: z.preprocess((v) => (v === '' ? null : v), z.coerce.number().int().positive().nullable().optional()),
  password: z.preprocess(blank, password.optional()),
  isActive: optBool,
});

export const contactSchema = z.object({
  organisation: reqStr(2, 150, 'Organisation'),
  contactType: z.enum(values(CONTACT_TYPES)),
  contactPerson: optStr(120),
  phone: phone('Phone', false),
  email: optEmail,
  district: optStr(80),
  address: optStr(255),
  coverageScope: z.enum(['all', 'districts']).default('districts'),
  coverageDistricts: z.array(z.string().trim().min(2).max(80)).max(200).default([]),
  notifyInApp: z.boolean().default(true),
  notifyEmail: z.boolean().default(true),
  notifySms: z.boolean().default(false),
  isActive: z.boolean().default(true),
  notes: optStr(500),
});

export const statusUpdateSchema = z.object({
  status: z.enum(STATUS_VALUES),
  comment: optStr(1000),
});

export const ackSchema = z.object({ note: optStr(500) });
export const noteSchema = z.object({ note: reqStr(2, 2000, 'Note') });
export const assignSchema = z.object({ contactId: z.coerce.number().int().positive(), note: optStr(500) });

export const feedbackSchema = z.object({
  reference: z.preprocess(blank, z.string().trim().toUpperCase().regex(/^RAERS-\d{4}-\d{6}$/).optional()),
  easeRating: z.coerce.number().int().min(1).max(5),
  clarityRating: z.preprocess(blank, z.coerce.number().int().min(1).max(5).optional()),
  comment: optStr(1000),
});

export const evaluationResultSchema = z.object({
  taskId: z.coerce.number().int().positive(),
  participantCode: reqStr(1, 40, 'Participant code'),
  participantRole: z.enum(['reporter', 'responder', 'admin']),
  completed: z.boolean(),
  durationSeconds: optInt(0, 86400),
  errorCount: z.preprocess(blank, z.coerce.number().int().min(0).max(1000).default(0)),
  assistanceNeeded: z.boolean().default(false),
  easeRating: optInt(1, 5),
  notes: optStr(1000),
  incidentReference: z.preprocess(blank, z.string().trim().toUpperCase().regex(/^RAERS-\d{4}-\d{6}$/).optional()),
});

export const evaluationTaskSchema = z.object({
  code: reqStr(1, 20, 'Code'),
  title: reqStr(3, 200, 'Title'),
  targetRole: z.enum(['reporter', 'responder', 'admin']),
  objective: optInt(1, 5),
  successCriteria: optStr(500),
  isActive: z.boolean().default(true),
});

export const settingsSchema = z.record(z.string().max(80), z.union([z.string().max(2000), z.number(), z.boolean()]));
