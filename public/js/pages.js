function setPageError(error) {
  const successEl = document.querySelector('[data-api-success]');
  if (successEl) successEl.textContent = '';
  showError(document.querySelector('[data-api-error]'), error);
}

function setPageSuccess(message) {
  const errorEl = document.querySelector('[data-api-error]');
  if (errorEl) errorEl.textContent = '';
  const successEl = document.querySelector('[data-api-success]');
  if (successEl) successEl.textContent = message;
}

function bindFileInputs() {
  document.querySelectorAll('input[type="file"]').forEach((input) => {
    const fileName = input.parentElement.querySelector('[data-file-name]')
      || input.closest('form')?.querySelector('[data-file-name]');
    if (!fileName) return;
    input.addEventListener('change', () => {
      fileName.textContent = input.files[0] ? `Selected file: ${input.files[0].name}` : '';
    });
    input.form?.addEventListener('reset', () => { fileName.textContent = ''; });
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function itemCard(item, manage) {
  const availability = item.quantity ? '<p style="color: green;">available</p>' : '<p style="color: red;">unavailable</p>';
  if (!manage) return `<div class="item-card" id="${item.itemID}"><div class="item-content-img"><img src="/item_pics/${encodeURIComponent(item.item_pic_id)}" alt="${item.itemID}"></div><div class="item-content"><div><p>Item ID: ${item.itemID}</p><p>Quantity: ${item.quantity}</p></div>${availability}</div><div class="item-content"><p>inquire: </p><div style="display: flex; height:90%;"><a href="mailto:maurismattio@gmail.com?subject=Inquire ITEM ID: ${item.itemID}"><i class="fas fa-envelope"></i></a><a href="https://www.facebook.com/profile.php?id=100064047673782"><i class="fa-brands fa-facebook"></i></a></div></div></div>`;
  return `<div class="item-edit-form-container" data-item="${item.itemID}"><div class="item-pfp-btn-container"><div class="item-pfp-container"><img class="item-img-pfp" src="/item_pics/${encodeURIComponent(item.item_pic_id)}" alt="${item.itemID}"></div><div class="item-changePfp-btn-container"><a class="item-changePfp-btn icon-button" href="/pages/doctor/change_item.html?id=${item.itemID}"><i class="fa-solid fa-image"></i></a></div></div><div class="item-quantity-container"><div>Item ID: ${item.itemID}</div><form data-quantity-form><div>Quantity: </div><input type="number" name="quantity" value="${item.quantity}" min="0" required><button type="submit">Change</button></form></div><div class="delete-btn-container"><button class="icon-button" type="button" data-delete-item><i class="fa-regular fa-trash-can"></i></button></div></div>`;
}

async function loadItems(manage = false) {
  const container = document.querySelector('[data-items]');
  if (!container) return;
  try {
    const { items } = await apiRequest('/items');
    container.innerHTML = items.length ? items.map((item) => itemCard(item, manage)).join('') : '<p>No items found.</p>';
    if (manage) bindItemManagement(container);
  } catch (error) { setPageError(error); }
}

function bindItemManagement(container) {
  container.querySelectorAll('[data-quantity-form]').forEach((form) => form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const itemID = form.closest('[data-item]').dataset.item;
    try { await apiRequest(`/items/${itemID}/quantity`, { method: 'PATCH', body: { quantity: Number(form.quantity.value) } }); await loadItems(true); setPageSuccess(`Item #${itemID} quantity updated.`); } catch (error) { setPageError(error); }
  }));
  container.querySelectorAll('[data-delete-item]').forEach((button) => button.addEventListener('click', async () => {
    const itemID = button.closest('[data-item]').dataset.item;
    try { await apiRequest(`/items/${itemID}`, { method: 'DELETE' }); await loadItems(true); setPageSuccess(`Item #${itemID} deleted.`); } catch (error) { setPageError(error); }
  }));
}

async function loadAnnouncements() {
  const container = document.querySelector('[data-announcements]');
  if (!container) return;
  try { const { announcements } = await apiRequest('/announcements'); container.innerHTML = announcements.length ? announcements.map((item) => `<div class="message-card"><p>${String(item.message).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</p></div>`).join('') : '<p>No items found.</p>'; } catch (error) { setPageError(error); }
}

function bindAuthForms() {
  const login = document.querySelector('#formLogin');
  if (login) login.addEventListener('submit', async (event) => { event.preventDefault(); try { const data = Object.fromEntries(new FormData(login)); await apiRequest('/auth/login', { method: 'POST', body: { emailLogin: data.emailLogin, passLogin: data.passLogin } }); window.location.href = pageForRole((await apiRequest('/auth/status')).user.role); } catch (error) { showError(login.querySelector('.error'), error); } });
  const signup = document.querySelector('#formSignup');
  if (signup) signup.addEventListener('submit', async (event) => { event.preventDefault(); try { const data = Object.fromEntries(new FormData(signup)); await apiRequest('/auth/register', { method: 'POST', body: data }); window.location.href = '/pages/register/log_in.html'; } catch (error) { showError(signup.querySelector('.error'), error); } });
}

function bindContactForm() {
  const form = document.querySelector('#contact-form');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const data = Object.fromEntries(new FormData(form));
      await apiRequest('/contact', { method: 'POST', body: data });
      form.reset();
      setPageSuccess('Your message has been sent.');
    } catch (error) {
      setPageError(error);
    }
  });
}

async function loadAbout(view = true) {
  try { const { about } = await apiRequest('/about'); if (!about) return; if (view) { for (const [key, value] of Object.entries(about)) document.querySelectorAll(`[data-about="${key}"]`).forEach((element) => { if (element.tagName === 'IMG') element.src = `/uploads/${encodeURIComponent(value)}`; else element.textContent = value || ''; }); } else { for (const key of ['doctorName', 'mobile', 'telephone', 'address', 'credentials']) { const input = document.querySelector(`[name="${key}"]`); if (input) input.value = about[key] || ''; } } } catch (error) { setPageError(error); }
}

function bindDoctorAbout() {
  document.querySelectorAll('[data-about-field]').forEach((form) => form.addEventListener('submit', async (event) => { event.preventDefault(); try { await apiRequest('/about', { method: 'PATCH', body: { [form.dataset.aboutField]: form.elements[form.dataset.aboutField].value } }); setPageSuccess(`${form.dataset.aboutField} updated successfully.`); } catch (error) { setPageError(error); } }));
  document.querySelectorAll('[data-about-image]').forEach((form) => form.addEventListener('submit', async (event) => { event.preventDefault(); const body = new FormData(); body.append('image', form.querySelector('input[type=file]').files[0]); try { await apiRequest(`/about/images/${form.dataset.aboutImage}`, { method: 'PATCH', body }); setPageSuccess(`${form.dataset.aboutImage} image updated successfully.`); } catch (error) { setPageError(error); } }));
}

async function loadProfile() {
  try { const { user } = await apiRequest('/profile'); document.querySelector('[data-profile="username"]').textContent = user.username; document.querySelector('[data-profile="email"]').textContent = user.email; document.querySelector('[data-profile="role"]').textContent = user.role; document.querySelector('#pfp_img').src = `/profile_pics/${encodeURIComponent(user.profile_pic_id)}`; } catch (error) { setPageError(error); }
}

function bindProfileImage() {
  const form = document.querySelector('#pfp-img-form');
  if (!form) return;
  form.addEventListener('submit', async (event) => { event.preventDefault(); const body = new FormData(); body.append('image', form.querySelector('input[type=file]').files[0]); try { await apiRequest('/profile/image', { method: 'PATCH', body }); setPageSuccess('Profile image updated successfully.'); } catch (error) { setPageError(error); } });
}

let cachedAccounts = [];
let currentLoggedUser = null;

function accountRow(account, currentUserID) {
  const isSelf = Number(account.userID) === Number(currentUserID);
  const role = ['patient', 'assistant', 'doctor'].includes(account.role) ? account.role : 'patient';
  const status = account.status === 'deactivated' ? 'deactivated' : 'active';
  const isDeactivated = status === 'deactivated';
  const nextStatus = isDeactivated ? 'active' : 'deactivated';
  const toggleLabel = isDeactivated ? 'Activate' : 'Deactivate';
  const toggleClass = isDeactivated ? 'btn-status-activate' : 'btn-status-deactivate';
  const avatar = account.profile_pic_id ? `/profile_pics/${encodeURIComponent(account.profile_pic_id)}` : '/profile_pics/default_pfp.jpg';

  return `<tr data-user-id="${account.userID}" class="${isDeactivated ? 'account-row-deactivated' : ''}">
    <td>
      <div class="account-user-cell">
        <img class="account-avatar" src="${avatar}" alt="${escapeHtml(account.username)}" onerror="this.src='/profile_pics/default_pfp.jpg'">
        <div>
          <div class="account-username">${escapeHtml(account.username)} ${isSelf ? '<span class="account-self-tag">(You)</span>' : ''}</div>
          <div class="account-id">ID #${account.userID}</div>
        </div>
      </div>
    </td>
    <td>${escapeHtml(account.email)}</td>
    <td>
      <span class="role-badge role-badge-${role}">${escapeHtml(role)}</span>
    </td>
    <td>
      <span class="status-badge status-badge-${status}">${isDeactivated ? 'Deactivated' : 'Active'}</span>
    </td>
    <td>
      ${isSelf ? '<span class="account-protected-note">Current doctor account</span>' : `
        <div class="account-actions">
          <form class="account-role-form" data-role-form>
            <select name="role" aria-label="Change role for ${escapeHtml(account.username)}">
              <option value="patient" ${role === 'patient' ? 'selected' : ''}>Patient</option>
              <option value="assistant" ${role === 'assistant' ? 'selected' : ''}>Assistant</option>
              <option value="doctor" ${role === 'doctor' ? 'selected' : ''}>Doctor</option>
            </select>
            <button type="submit" class="btn-role-save">Update Role</button>
          </form>
          <button type="button" class="btn-status-toggle ${toggleClass}" data-toggle-status="${nextStatus}">
            ${toggleLabel}
          </button>
        </div>
      `}
    </td>
  </tr>`;
}

function renderAccountsList() {
  const tbody = document.querySelector('[data-accounts-list]');
  if (!tbody) return;

  const search = (document.querySelector('#account-search')?.value || '').trim().toLowerCase();
  const roleFilter = document.querySelector('#account-role-filter')?.value || 'all';
  const statusFilter = document.querySelector('#account-status-filter')?.value || 'all';

  const filtered = cachedAccounts.filter((acc) => {
    const role = acc.role || 'patient';
    const status = acc.status || 'active';
    const matchesSearch = !search
      || String(acc.username || '').toLowerCase().includes(search)
      || String(acc.email || '').toLowerCase().includes(search)
      || String(acc.userID).includes(search);
    const matchesRole = roleFilter === 'all' || role === roleFilter;
    const matchesStatus = statusFilter === 'all' || status === statusFilter;
    return matchesSearch && matchesRole && matchesStatus;
  });

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="centerText">No matching accounts found.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((acc) => accountRow(acc, currentLoggedUser?.userID)).join('');
  bindAccountActions(tbody);
}

function bindAccountActions(tbody) {
  tbody.querySelectorAll('[data-role-form]').forEach((form) => {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const userID = form.closest('[data-user-id]').dataset.userId;
      const role = form.elements.role.value;
      try {
        await apiRequest(`/users/${userID}/role`, { method: 'PATCH', body: { role } });
        setPageSuccess(`Updated user #${userID} role to ${role}.`);
        await loadAccounts();
      } catch (error) {
        setPageError(error);
      }
    });
  });

  tbody.querySelectorAll('[data-toggle-status]').forEach((button) => {
    button.addEventListener('click', async () => {
      const userID = button.closest('[data-user-id]').dataset.userId;
      const status = button.dataset.toggleStatus;
      try {
        await apiRequest(`/users/${userID}/status`, { method: 'PATCH', body: { status } });
        setPageSuccess(`Account #${userID} is now ${status}.`);
        await loadAccounts();
      } catch (error) {
        setPageError(error);
      }
    });
  });
}

async function loadAccounts() {
  const tbody = document.querySelector('[data-accounts-list]');
  if (!tbody) return;
  try {
    const { users } = await apiRequest('/users');
    cachedAccounts = users || [];
    renderAccountsList();
  } catch (error) {
    setPageError(error);
  }
}

function bindAccountFilters() {
  document.querySelector('#account-search')?.addEventListener('input', renderAccountsList);
  document.querySelector('#account-role-filter')?.addEventListener('change', renderAccountsList);
  document.querySelector('#account-status-filter')?.addEventListener('change', renderAccountsList);
}

let cachedAppointments = [];

function formatTimeSlotLabel(slot) {
  const labels = {
    '09:00': '09:00 AM',
    '10:00': '10:00 AM',
    '11:00': '11:00 AM',
    '13:00': '01:00 PM',
    '14:00': '02:00 PM',
    '15:00': '03:00 PM',
    '16:00': '04:00 PM',
  };
  return labels[slot] || slot;
}

function appointmentRow(app, userRole) {
  const isStaff = ['doctor', 'assistant'].includes(userRole);
  const status = ['pending', 'confirmed', 'completed', 'cancelled'].includes(app.status) ? app.status : 'pending';
  const gcalLink = app.googleEventLink || '#';
  const gcalSyncedBadge = app.googleEventId
    ? '<span class="gcal-synced-tag" title="Synced directly via Google Calendar API"><i class="fa-solid fa-check"></i> API Synced</span>'
    : '';

  let actionControls = '';
  if (isStaff) {
    actionControls = `
      <form class="account-role-form" data-appointment-status-form>
        <select name="status" aria-label="Change appointment status">
          <option value="pending" ${status === 'pending' ? 'selected' : ''}>Pending</option>
          <option value="confirmed" ${status === 'confirmed' ? 'selected' : ''}>Confirmed</option>
          <option value="completed" ${status === 'completed' ? 'selected' : ''}>Completed</option>
          <option value="cancelled" ${status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
        </select>
        <button type="submit" class="btn-role-save">Update</button>
      </form>
    `;
  } else if (status !== 'cancelled' && status !== 'completed') {
    actionControls = `
      <button type="button" class="btn-status-toggle btn-status-deactivate" data-cancel-appointment>
        Cancel
      </button>
    `;
  }

  return `<tr data-appointment-id="${app.appointmentID}" class="${status === 'cancelled' ? 'account-row-deactivated' : ''}">
    <td>
      <div class="account-username">${escapeHtml(app.appointmentDate)}</div>
      <div class="account-id">${escapeHtml(formatTimeSlotLabel(app.appointmentTime))}</div>
    </td>
    <td>
      <div class="account-username">${escapeHtml(app.patientName)}</div>
      <div class="account-id">${escapeHtml(app.patientEmail)}</div>
    </td>
    <td>
      <div class="account-username">${escapeHtml(app.serviceType)}</div>
      ${app.notes ? `<div class="account-id">${escapeHtml(app.notes)}</div>` : ''}
    </td>
    <td>
      <span class="status-badge appointment-badge-${status}">${escapeHtml(status)}</span>
      ${gcalSyncedBadge}
    </td>
    <td>
      <div class="account-actions">
        <a class="btn-gcal-link" href="${escapeHtml(gcalLink)}" target="_blank" rel="noopener noreferrer">
          <i class="fa-brands fa-google"></i> ${app.googleEventId ? 'Open in Google Calendar' : 'Add to Google Calendar'}
        </a>
        ${actionControls}
      </div>
    </td>
  </tr>`;
}

function renderAppointmentsList() {
  const tbody = document.querySelector('[data-appointments-list]');
  if (!tbody) return;

  const statusFilter = document.querySelector('#appointment-status-filter')?.value || 'all';
  const filtered = cachedAppointments.filter((app) => statusFilter === 'all' || app.status === statusFilter);

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="centerText">No appointments found.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((app) => appointmentRow(app, currentLoggedUser?.role)).join('');
  bindAppointmentRowActions(tbody);
}

function bindAppointmentRowActions(tbody) {
  tbody.querySelectorAll('[data-appointment-status-form]').forEach((form) => {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const appointmentID = form.closest('[data-appointment-id]').dataset.appointmentId;
      const status = form.elements.status.value;
      try {
        const res = await apiRequest(`/appointments/${appointmentID}/status`, { method: 'PATCH', body: { status } });
        setPageSuccess(res.message || `Appointment #${appointmentID} updated to ${status}.`);
        await loadAppointments();
      } catch (error) {
        setPageError(error);
      }
    });
  });

  tbody.querySelectorAll('[data-cancel-appointment]').forEach((button) => {
    button.addEventListener('click', async () => {
      const appointmentID = button.closest('[data-appointment-id]').dataset.appointmentId;
      try {
        await apiRequest(`/appointments/${appointmentID}/status`, { method: 'PATCH', body: { status: 'cancelled' } });
        setPageSuccess(`Appointment #${appointmentID} cancelled.`);
        await loadAppointments();
      } catch (error) {
        setPageError(error);
      }
    });
  });
}

async function loadAppointments() {
  const tbody = document.querySelector('[data-appointments-list]');
  if (!tbody) return;
  try {
    const data = await apiRequest('/appointments');
    cachedAppointments = data.appointments || [];

    const pill = document.querySelector('[data-gcal-status]');
    if (pill && data.googleCalendar) {
      pill.title = data.googleCalendar.message;
      pill.innerHTML = `<i class="fa-brands fa-google"></i> <span>${escapeHtml(
        data.googleCalendar.configured
          ? 'Google Calendar API v3 Connected'
          : 'Google Calendar Event Sync Ready',
      )}</span>`;
    }

    const heading = document.querySelector('[data-appointments-heading]');
    if (heading && currentLoggedUser) {
      heading.textContent = ['doctor', 'assistant'].includes(currentLoggedUser.role)
        ? 'All Clinic Appointments (Doctor / Assistant View)'
        : 'My Scheduled Appointments';
    }

    renderAppointmentsList();
  } catch (error) {
    setPageError(error);
  }
}

function bindAppointmentsPage() {
  const dateInput = document.querySelector('#appointmentDate');
  if (dateInput) {
    const today = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const minDate = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    dateInput.min = minDate;
    if (!dateInput.value) dateInput.value = minDate;
  }

  document.querySelector('#appointment-status-filter')?.addEventListener('change', renderAppointmentsList);

  const form = document.querySelector('#book-appointment-form');
  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const body = Object.fromEntries(new FormData(form));
      try {
        const result = await apiRequest('/appointments', { method: 'POST', body });
        setPageSuccess(result.message || 'Appointment booked!');
        form.elements.notes.value = '';
        await loadAppointments();
      } catch (error) {
        setPageError(error);
      }
    });
  }
}

async function bindPage() {
  currentLoggedUser = await loadShell();
  bindFileInputs();
  const page = document.body.dataset.page;
  bindAuthForms();
  if (['home', 'patient'].includes(page)) { loadItems(false); loadAnnouncements(); }
  if (['doctor', 'assistant'].includes(page)) { loadItems(true); loadAnnouncements(); }
  if (page === 'doctor-accounts') { bindAccountFilters(); loadAccounts(); }
  if (page === 'appointments') { bindAppointmentsPage(); loadAppointments(); }
  if (page === 'about') loadAbout(true);
  bindContactForm();
  if (page === 'about-editor') { loadAbout(false); bindDoctorAbout(); }
  if (page === 'profile') loadProfile();
  if (page === 'profile-picture') bindProfileImage();
  if (page === 'change-item') document.querySelector('#item-edit-img-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const itemID = new URLSearchParams(window.location.search).get('id');
    const form = event.currentTarget;
    const file = form.querySelector('input[type=file]').files[0];
    if (!itemID) return setPageError(new Error('Item ID is required'));
    if (!file) return setPageError(new Error('Select an image'));
    const body = new FormData(form);
    body.set('image', file);
    try { await apiRequest(`/items/${encodeURIComponent(itemID)}/image`, { method: 'PATCH', body }); setPageSuccess('Item image updated successfully.'); } catch (error) { setPageError(error); }
  });
  const addForm = document.querySelector('[data-add-item]');
  if (addForm) addForm.addEventListener('submit', async (event) => { event.preventDefault(); const body = new FormData(addForm); try { await apiRequest('/items', { method: 'POST', body }); addForm.reset(); await loadItems(true); setPageSuccess('Item added successfully.'); } catch (error) { setPageError(error); } });
  const announcementForm = document.querySelector('[data-announcement-form]');
  if (announcementForm) announcementForm.addEventListener('submit', async (event) => { event.preventDefault(); try { await apiRequest('/announcements', { method: 'POST', body: { message: announcementForm.message.value } }); announcementForm.reset(); await loadAnnouncements(); setPageSuccess('Announcement posted successfully.'); } catch (error) { setPageError(error); } });
}

document.addEventListener('DOMContentLoaded', bindPage);
