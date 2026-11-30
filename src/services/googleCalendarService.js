const crypto = require('node:crypto');

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_CALENDAR_BASE = 'https://www.googleapis.com/calendar/v3';
const CLINIC_LOCATION = 'Denzo Optical Clinic, Central Nautical Highway, Yati, Liloan, Cebu';
const CLINIC_TIMEZONE = 'Asia/Manila';

function isServiceAccountConfigured() {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL
    && process.env.GOOGLE_PRIVATE_KEY
    && process.env.GOOGLE_CALENDAR_ID,
  );
}

function isPublicReadConfigured() {
  return Boolean(process.env.GOOGLE_CALENDAR_API_KEY && process.env.GOOGLE_CALENDAR_ID);
}

function base64UrlEncode(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buffer.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function getAccessToken() {
  if (!isServiceAccountConfigured()) return null;

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claimSet = {
    iss: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL.trim(),
    scope: 'https://www.googleapis.com/auth/calendar',
    aud: GOOGLE_TOKEN_URL,
    exp: now + 3600,
    iat: now,
  };

  const unsignedJwt = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(claimSet))}`;
  const rawPrivateKey = process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n');

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = signer.sign(rawPrivateKey);
  const assertion = `${unsignedJwt}.${base64UrlEncode(signature)}`;

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new Error(`Google OAuth token exchange failed (${response.status}): ${errBody}`);
  }

  const payload = await response.json();
  return payload.access_token;
}

function toManilaIsoRange(dateStr, timeStr, durationMinutes = 45) {
  const [year, month, day] = String(dateStr).split('-').map(Number);
  const [hour, minute] = String(timeStr).split(':').map(Number);

  // Create UTC timestamp representing Manila wall-clock time, then format +08:00
  const startUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const endUtcMs = startUtcMs + durationMinutes * 60 * 1000;

  const formatLocalIso = (ms) => {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00+08:00`;
  };

  const formatCompactUtc = (ms) => {
    // Manila is UTC+8, so subtract 8 hours to get real UTC time for Google Calendar template URL
    const realUtc = new Date(ms - 8 * 60 * 60 * 1000);
    return realUtc.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  };

  return {
    startDateTime: formatLocalIso(startUtcMs),
    endDateTime: formatLocalIso(endUtcMs),
    compactStartUtc: formatCompactUtc(startUtcMs),
    compactEndUtc: formatCompactUtc(endUtcMs),
  };
}

function buildAddToGoogleCalendarUrl({ serviceType, patientName, patientEmail, appointmentDate, appointmentTime, notes }) {
  const range = toManilaIsoRange(appointmentDate, appointmentTime, 45);
  const title = `Denzo Optical: ${serviceType} (${patientName})`;
  const details = [
    `Patient: ${patientName} (${patientEmail})`,
    `Service: ${serviceType}`,
    notes ? `Notes: ${notes}` : '',
    'Booked via Denzo Optical Clinic System',
  ].filter(Boolean).join('\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${range.compactStartUtc}/${range.compactEndUtc}`,
    details,
    location: CLINIC_LOCATION,
    ctz: CLINIC_TIMEZONE,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

async function createCalendarEvent(appointment) {
  const templateUrl = buildAddToGoogleCalendarUrl(appointment);
  if (!isServiceAccountConfigured()) {
    return {
      synced: false,
      googleEventId: null,
      googleEventLink: templateUrl,
      mode: 'template_link',
    };
  }

  try {
    const accessToken = await getAccessToken();
    const calendarId = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID.trim());
    const range = toManilaIsoRange(appointment.appointmentDate, appointment.appointmentTime, 45);

    const eventResource = {
      summary: `Denzo Optical: ${appointment.serviceType} - ${appointment.patientName}`,
      location: CLINIC_LOCATION,
      description: [
        `Patient: ${appointment.patientName}`,
        `Email: ${appointment.patientEmail}`,
        `Service: ${appointment.serviceType}`,
        `Status: ${appointment.status || 'pending'}`,
        appointment.notes ? `Notes: ${appointment.notes}` : '',
      ].filter(Boolean).join('\n'),
      start: {
        dateTime: range.startDateTime,
        timeZone: CLINIC_TIMEZONE,
      },
      end: {
        dateTime: range.endDateTime,
        timeZone: CLINIC_TIMEZONE,
      },
    };

    const response = await fetch(`${GOOGLE_CALENDAR_BASE}/calendars/${calendarId}/events`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(eventResource),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Google Calendar API insert failed (${response.status}): ${errText}`);
    }

    const created = await response.json();
    return {
      synced: true,
      googleEventId: created.id || null,
      googleEventLink: created.htmlLink || templateUrl,
      mode: 'service_account',
    };
  } catch (error) {
    console.warn('Google Calendar API sync fallback:', error.message);
    return {
      synced: false,
      googleEventId: null,
      googleEventLink: templateUrl,
      mode: 'fallback_template',
      warning: error.message,
    };
  }
}

async function updateCalendarEventStatus(googleEventId, appointment) {
  if (!googleEventId || !isServiceAccountConfigured()) return false;

  try {
    const accessToken = await getAccessToken();
    const calendarId = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID.trim());

    if (appointment.status === 'cancelled') {
      const delRes = await fetch(`${GOOGLE_CALENDAR_BASE}/calendars/${calendarId}/events/${encodeURIComponent(googleEventId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      return delRes.ok;
    }

    const statusPrefix = appointment.status === 'confirmed' ? '[CONFIRMED] ' : `[${String(appointment.status).toUpperCase()}] `;
    const patchRes = await fetch(`${GOOGLE_CALENDAR_BASE}/calendars/${calendarId}/events/${encodeURIComponent(googleEventId)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: `${statusPrefix}Denzo Optical: ${appointment.serviceType} - ${appointment.patientName}`,
      }),
    });
    return patchRes.ok;
  } catch (error) {
    console.warn('Google Calendar API update warning:', error.message);
    return false;
  }
}

async function fetchUpcomingCalendarEvents(maxResults = 10) {
  const calendarId = encodeURIComponent((process.env.GOOGLE_CALENDAR_ID || 'primary').trim());
  const timeMin = new Date().toISOString();

  if (isServiceAccountConfigured()) {
    const accessToken = await getAccessToken();
    const params = new URLSearchParams({
      timeMin,
      maxResults: String(maxResults),
      singleEvents: 'true',
      orderBy: 'startTime',
    });
    const response = await fetch(`${GOOGLE_CALENDAR_BASE}/calendars/${calendarId}/events?${params}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) throw new Error(`Google Calendar events fetch failed (${response.status})`);
    const data = await response.json();
    return { source: 'google_calendar_api', events: data.items || [] };
  }

  if (isPublicReadConfigured()) {
    const params = new URLSearchParams({
      key: process.env.GOOGLE_CALENDAR_API_KEY.trim(),
      timeMin,
      maxResults: String(maxResults),
      singleEvents: 'true',
      orderBy: 'startTime',
    });
    const response = await fetch(`${GOOGLE_CALENDAR_BASE}/calendars/${calendarId}/events?${params}`);
    if (!response.ok) throw new Error(`Google Calendar public events fetch failed (${response.status})`);
    const data = await response.json();
    return { source: 'google_calendar_api_key', events: data.items || [] };
  }

  return { source: 'local_only', events: [] };
}

function getIntegrationStatus() {
  if (isServiceAccountConfigured()) {
    return {
      configured: true,
      mode: 'service_account',
      calendarId: process.env.GOOGLE_CALENDAR_ID,
      message: 'Google Calendar REST API v3 active (Service Account read/write sync enabled)',
    };
  }
  if (isPublicReadConfigured()) {
    return {
      configured: true,
      mode: 'api_key_read_plus_template',
      calendarId: process.env.GOOGLE_CALENDAR_ID,
      message: 'Google Calendar REST API v3 active (API Key read + Direct Google Calendar event links)',
    };
  }
  return {
    configured: false,
    mode: 'template_link',
    calendarId: process.env.GOOGLE_CALENDAR_ID || 'primary',
    message: 'Google Calendar Direct Event Links active (Add GOOGLE_SERVICE_ACCOUNT_EMAIL & GOOGLE_PRIVATE_KEY in .env for automatic background calendar push)',
  };
}

module.exports = {
  createCalendarEvent,
  updateCalendarEventStatus,
  fetchUpcomingCalendarEvents,
  buildAddToGoogleCalendarUrl,
  getIntegrationStatus,
};
