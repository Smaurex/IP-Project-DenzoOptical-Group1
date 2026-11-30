const db = require('../config/db');
const googleCalendar = require('../services/googleCalendarService');

const VALID_SERVICES = [
  'Comprehensive Eye Exam',
  'Frame & Lens Fitting',
  'Contact Lens Consultation',
  'Follow-up Checkup',
  'Prescription Verification',
];

const VALID_SLOTS = [
  '09:00',
  '10:00',
  '11:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
];

const VALID_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];

let appointmentsTableEnsured = false;

async function ensureAppointmentsTable() {
  if (appointmentsTableEnsured) return;
  try {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS appointments (
        appointmentID INT(11) NOT NULL AUTO_INCREMENT,
        userID INT(11) NOT NULL,
        serviceType VARCHAR(100) NOT NULL,
        appointmentDate DATE NOT NULL,
        appointmentTime VARCHAR(20) NOT NULL,
        notes TEXT DEFAULT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        googleEventId VARCHAR(255) DEFAULT NULL,
        googleEventLink VARCHAR(500) DEFAULT NULL,
        createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (appointmentID)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
    `);
    appointmentsTableEnsured = true;
  } catch {
    // Subsequent query will report DB error if connection fails
  }
}

function formatDateOnly(val) {
  if (!val) return '';
  if (val instanceof Date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${val.getFullYear()}-${pad(val.getMonth() + 1)}-${pad(val.getDate())}`;
  }
  return String(val).slice(0, 10);
}

async function list(req, res, next) {
  try {
    await ensureAppointmentsTable();
    const isStaff = ['doctor', 'assistant'].includes(req.user.role);

    let query = `
      SELECT a.appointmentID, a.userID, a.serviceType, a.appointmentDate, a.appointmentTime,
             a.notes, a.status, a.googleEventId, a.googleEventLink, a.createdAt,
             u.username AS patientName, u.email AS patientEmail
      FROM appointments a
      LEFT JOIN users u ON a.userID = u.userID
    `;
    const params = [];

    if (!isStaff) {
      query += ' WHERE a.userID = ?';
      params.push(req.user.userID);
    }

    query += ' ORDER BY a.appointmentDate ASC, a.appointmentTime ASC, a.appointmentID DESC';

    const [rows] = await db.execute(query, params);
    const appointments = rows.map((row) => {
      const dateStr = formatDateOnly(row.appointmentDate);
      const patientName = row.patientName || req.user.username || 'Patient';
      const patientEmail = row.patientEmail || req.user.email || '';
      const fallbackLink = googleCalendar.buildAddToGoogleCalendarUrl({
        serviceType: row.serviceType,
        patientName,
        patientEmail,
        appointmentDate: dateStr,
        appointmentTime: row.appointmentTime,
        notes: row.notes,
      });

      return {
        ...row,
        appointmentDate: dateStr,
        patientName,
        patientEmail,
        googleEventLink: row.googleEventLink || fallbackLink,
      };
    });

    return res.json({
      appointments,
      googleCalendar: googleCalendar.getIntegrationStatus(),
      availableServices: VALID_SERVICES,
      availableSlots: VALID_SLOTS,
    });
  } catch (error) {
    return next(error);
  }
}

async function create(req, res, next) {
  try {
    await ensureAppointmentsTable();
    const { serviceType, appointmentDate, appointmentTime, notes } = req.body;

    if (!serviceType || !appointmentDate || !appointmentTime) {
      return res.status(400).json({ error: 'Service type, date, and time slot are required' });
    }
    if (!VALID_SERVICES.includes(serviceType)) {
      return res.status(400).json({ error: 'Invalid service type selected' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate)) {
      return res.status(400).json({ error: 'Appointment date must be in YYYY-MM-DD format' });
    }
    if (!VALID_SLOTS.includes(appointmentTime)) {
      return res.status(400).json({ error: 'Invalid clinic time slot selected' });
    }

    // Check if the date/time slot is already booked by an active (non-cancelled) appointment
    const [conflicts] = await db.execute(
      "SELECT appointmentID FROM appointments WHERE appointmentDate = ? AND appointmentTime = ? AND status != 'cancelled'",
      [appointmentDate, appointmentTime],
    );
    if (conflicts.length) {
      return res.status(409).json({ error: 'This date and time slot is already booked. Please choose another time.' });
    }

    const cleanNotes = notes ? String(notes).trim().slice(0, 500) : null;
    const calendarResult = await googleCalendar.createCalendarEvent({
      serviceType,
      patientName: req.user.username,
      patientEmail: req.user.email,
      appointmentDate,
      appointmentTime,
      notes: cleanNotes,
      status: 'pending',
    });

    const [result] = await db.execute(
      `INSERT INTO appointments
        (userID, serviceType, appointmentDate, appointmentTime, notes, status, googleEventId, googleEventLink)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [
        req.user.userID,
        serviceType,
        appointmentDate,
        appointmentTime,
        cleanNotes,
        calendarResult.googleEventId,
        calendarResult.googleEventLink,
      ],
    );

    return res.status(201).json({
      appointmentID: result.insertId,
      googleSynced: calendarResult.synced,
      googleEventId: calendarResult.googleEventId,
      googleEventLink: calendarResult.googleEventLink,
      mode: calendarResult.mode,
      message: calendarResult.synced
        ? 'Appointment booked and synced to Google Calendar!'
        : 'Appointment booked! Use the Google Calendar button to save it to your calendar.',
    });
  } catch (error) {
    return next(error);
  }
}

async function updateStatus(req, res, next) {
  try {
    await ensureAppointmentsTable();
    const appointmentID = Number(req.params.appointmentID);
    const { status } = req.body;

    if (!Number.isInteger(appointmentID) || appointmentID <= 0) {
      return res.status(400).json({ error: 'Invalid appointment ID' });
    }
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Status must be pending, confirmed, completed, or cancelled' });
    }

    const [rows] = await db.execute(
      `SELECT a.*, u.username AS patientName, u.email AS patientEmail
       FROM appointments a
       LEFT JOIN users u ON a.userID = u.userID
       WHERE a.appointmentID = ?`,
      [appointmentID],
    );
    const existing = rows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    const isStaff = ['doctor', 'assistant'].includes(req.user.role);
    if (!isStaff) {
      if (Number(existing.userID) !== Number(req.user.userID)) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      if (status !== 'cancelled') {
        return res.status(403).json({ error: 'Patients can only cancel their own appointments' });
      }
    }

    await db.execute('UPDATE appointments SET status = ? WHERE appointmentID = ?', [status, appointmentID]);

    const dateStr = formatDateOnly(existing.appointmentDate);
    let googleEventId = existing.googleEventId;
    let googleEventLink = existing.googleEventLink;
    let googleSynced = false;

    if (status === 'confirmed' && !googleEventId) {
      // Attempt to push confirmed event to Google Calendar API if service account is configured
      const created = await googleCalendar.createCalendarEvent({
        serviceType: existing.serviceType,
        patientName: existing.patientName || 'Patient',
        patientEmail: existing.patientEmail || '',
        appointmentDate: dateStr,
        appointmentTime: existing.appointmentTime,
        notes: existing.notes,
        status: 'confirmed',
      });
      googleSynced = created.synced;
      if (created.googleEventId) {
        googleEventId = created.googleEventId;
        googleEventLink = created.googleEventLink;
        await db.execute(
          'UPDATE appointments SET googleEventId = ?, googleEventLink = ? WHERE appointmentID = ?',
          [googleEventId, googleEventLink, appointmentID],
        );
      }
    } else if (googleEventId) {
      googleSynced = await googleCalendar.updateCalendarEventStatus(googleEventId, {
        ...existing,
        appointmentDate: dateStr,
        status,
      });
    }

    return res.json({
      appointmentID,
      status,
      googleSynced,
      googleEventId,
      googleEventLink,
      message: `Appointment #${appointmentID} marked as ${status}.`,
    });
  } catch (error) {
    return next(error);
  }
}

async function googleFeed(_req, res, next) {
  try {
    await ensureAppointmentsTable();
    const status = googleCalendar.getIntegrationStatus();
    let remote = { source: 'local_only', events: [] };
    try {
      remote = await googleCalendar.fetchUpcomingCalendarEvents(10);
    } catch (err) {
      remote = { source: 'error', events: [], warning: err.message };
    }
    return res.json({
      integration: status,
      remote,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { list, create, updateStatus, googleFeed };
