/**
 * js/auth.js
 * Google Sign-In handler & role/company-scope checking helpers.
 */
window.Auth = {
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

  init() {
    const gate = document.getElementById('authGate');
    gate.classList.remove('hidden');

    if (window.AppState.isDemoMode) {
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
          window.App.enterApp();
        });
      });
      return;
    }

    // Production Google Identity Services
    const tryRender = () => {
      if (window.google?.accounts?.id && window.APP_CONFIG.GOOGLE_CLIENT_ID) {
        google.accounts.id.initialize({
          client_id: window.APP_CONFIG.GOOGLE_CLIENT_ID,
          callback: async (resp) => {
            try {
              window.AppState.idToken = resp.credential;
              await window.App.enterApp();
            } catch (e) {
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
    window.AppState.user = null;
    window.AppState.idToken = null;
    window.AppState.activeCycle = null;
    window.AppState.pendingImportPreview = null;
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('authGate').classList.remove('hidden');
  }
};
