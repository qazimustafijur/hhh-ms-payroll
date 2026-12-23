/**
 * js/auth.js
 * Google Sign-In handler & role/company-scope checking helpers.
 * Persists active Google ID token in sessionStorage across refreshes (until expired or Sign out).
 */
window.Auth = {
  TOKEN_KEY: 'pgo_payroll_id_token',
  USER_KEY: 'pgo_payroll_user',

  hasRole(minRole) {
    const level = window.APP_CONFIG.ROLE_LEVEL[window.AppState.user?.role] || 0;
    return level >= (window.APP_CONFIG.ROLE_LEVEL[minRole] || 99);
  },

  canEditCycle(cyc) {
    if (!cyc) return false;
    if (cyc.status === 'APPROVED_LOCKED') return this.hasRole('APPROVER');
    if (cyc.status === 'SUBMITTED' || cyc.status === 'CHECKED') return this.hasRole('CHECKER');
    return this.hasRole('MAKER'); // DRAFT
  },

  canAccessCompany(company) {
    const u = window.AppState.user;
    if (!u) return false;
    if (u.role === 'ADMIN' || u.companyScope === 'BOTH') return true;
    return String(u.companyScope || '').toUpperCase() === String(company || '').toUpperCase();
  },

  isTokenValid(token) {
    try {
      const part = String(token || '').split('.')[1];
      if (!part) return false;
      const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(atob(b64));
      return payload.exp && (payload.exp * 1000) > Date.now() + 15000;
    } catch (e) {
      return false;
    }
  },

  init() {
    const gate = document.getElementById('authGate');
    gate.classList.remove('hidden');

    if (window.AppState.isDemoMode) {
      const savedUser = sessionStorage.getItem(this.USER_KEY);
      if (savedUser) {
        try {
          window.AppState.user = JSON.parse(savedUser);
          window.App.enterApp();
          return;
        } catch (e) { sessionStorage.removeItem(this.USER_KEY); }
      }
      document.getElementById('demoAuthBox').classList.remove('hidden');
      document.querySelectorAll('[data-demo-role]').forEach(btn => {
        btn.addEventListener('click', () => {
          const role = btn.getAttribute('data-demo-role');
          const selectedScope = document.getElementById('demoCompanyScope')?.value || 'BOTH';
          const companyScope = role === 'ADMIN' ? 'BOTH' : selectedScope;
          window.AppState.user = {
            email: role.toLowerCase() + (companyScope !== 'BOTH' ? '.' + companyScope.toLowerCase() : '') + '@example.com',
            name: 'Demo ' + role,
            role,
            companyScope
          };
          sessionStorage.setItem(this.USER_KEY, JSON.stringify(window.AppState.user));
          window.App.enterApp();
        });
      });
      return;
    }

    // Production: restore saved Google Sign-In session on refresh if token is not expired
    const savedToken = sessionStorage.getItem(this.TOKEN_KEY);
    if (savedToken && this.isTokenValid(savedToken)) {
      window.AppState.idToken = savedToken;
      window.App.enterApp().catch(err => {
        sessionStorage.removeItem(this.TOKEN_KEY);
        window.AppState.idToken = null;
        document.getElementById('authError').textContent = err.message;
        this.renderGoogleButton();
      });
      return;
    } else if (savedToken) {
      sessionStorage.removeItem(this.TOKEN_KEY);
    }

    this.renderGoogleButton();
  },

  renderGoogleButton() {
    const tryRender = () => {
      if (window.google?.accounts?.id && window.APP_CONFIG.GOOGLE_CLIENT_ID) {
        google.accounts.id.initialize({
          client_id: window.APP_CONFIG.GOOGLE_CLIENT_ID,
          callback: async (resp) => {
            try {
              window.AppState.idToken = resp.credential;
              sessionStorage.setItem(this.TOKEN_KEY, resp.credential);
              await window.App.enterApp();
            } catch (e) {
              sessionStorage.removeItem(this.TOKEN_KEY);
              window.AppState.idToken = null;
              document.getElementById('authError').textContent = e.message;
            }
          }
        });
        google.accounts.id.renderButton(document.getElementById('googleBtnContainer'), {
          theme: 'outline', size: 'large', width: 280
        });
      } else {
        setTimeout(tryRender, 200);
      }
    };
    tryRender();
  },

  signOut() {
    sessionStorage.removeItem(this.TOKEN_KEY);
    sessionStorage.removeItem(this.USER_KEY);
    window.AppState.user = null;
    window.AppState.idToken = null;
    window.AppState.activeCycle = null;
    window.AppState.pendingImportPreview = null;
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('authGate').classList.remove('hidden');
    if (!window.AppState.isDemoMode) this.renderGoogleButton();
  }
};