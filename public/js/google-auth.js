// "Sign in with Google" button for the sign-up and log-in pages.
// Needs: api.js (apiRequest, showError, pageForRole) loaded before this file.
(async function initGoogleSignIn() {
  const wrapper = document.getElementById('google-signin-wrapper');
  const container = document.getElementById('google-signin');
  if (!wrapper || !container) return;

  const errorBox = wrapper.querySelector('[data-google-error]');

  async function handleCredential(response) {
    try {
      const data = await window.apiRequest('/auth/google', {
        method: 'POST',
        body: { credential: response.credential },
      });
      window.location.href = window.pageForRole(data.user.role);
    } catch (error) {
      window.showError(errorBox, error);
    }
  }

  let clientId;
  try {
    ({ clientId } = await window.apiRequest('/auth/google/config'));
  } catch {
    wrapper.hidden = true; // Google sign-in is not configured: hide the button quietly.
    return;
  }

  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.async = true;
  script.defer = true;
  script.onload = () => {
    window.google.accounts.id.initialize({ client_id: clientId, callback: handleCredential });
    window.google.accounts.id.renderButton(container, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      shape: 'rectangular',
      text: document.body.dataset.page === 'signup' ? 'signup_with' : 'signin_with',
    });
  };
  script.onerror = () => window.showError(errorBox, 'Could not load Google sign-in. Check your internet connection.');
  document.head.appendChild(script);
})();
