const { getAuthenticatedUser } = require('./auth');

function homeForRole(role) {
  if (role === 'doctor') return '/pages/doctor/index.html';
  if (role === 'assistant') return '/pages/assistant/index.html';
  return '/pages/patient/index.html';
}

function canAccessPage(role, roles) {
  return roles.includes(role);
}

function requirePageAccess(...roles) {
  return async (req, res, next) => {
    try {
      const result = await getAuthenticatedUser(req, res);
      if (!result.user) return res.redirect('/pages/register/log_in.html');
      req.user = result.user;
      if (!canAccessPage(req.user.role, roles)) return res.redirect(homeForRole(req.user.role));
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = { canAccessPage, homeForRole, requirePageAccess };
