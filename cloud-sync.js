(() => {
  'use strict';

  const SUPABASE_URL = 'https://xocljgjmczyjclngtjlx.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_V8rLKiwKRtrPpp_gLcv2dg_V2E7VfTA';
  const TABLE = 'AQUA_NOVA';
  const BUSINESS_KEY = 'AQUA_NOVA';
  const STORAGE_KEY = 'aquaNovaData';
  window.aquaNovaCurrentEmail = '';
  window.aquaNovaIsOwner = false;

  const gate = document.createElement('div');
  gate.id = 'cloud-gate';
  gate.innerHTML = `
    <section class="cloud-card" aria-live="polite">
      <div class="cloud-brand"><img src="logo-aqua-nova.jpeg" alt="Logotipo AQUA NOVA"><span>AQUA NOVA · ACCESO DEL PERSONAL</span></div>
      <h1 id="cloud-title">Conectando la base compartida</h1>
      <p id="cloud-message">Los pedidos, clientes, notas, ingresos, gastos y bitácoras se guardarán en la nube.</p>
      <div id="cloud-error" class="cloud-error" role="alert"></div>
      <section id="cloud-login">
        <label for="cloud-email">Usuario (correo autorizado)</label>
        <input id="cloud-email" type="email" autocomplete="username" placeholder="nombre@correo.com">
        <div class="cloud-actions">
          <button id="cloud-send-code">Enviar código al correo</button>
        </div>
      </section>
      <section id="cloud-email-code-step" class="cloud-hidden">
        <p class="cloud-note">Usa el código numérico del correo. Si tu cuenta recibe un enlace, ábrelo en esta página.</p>
        <label for="cloud-email-code">Código recibido por correo (si aparece)</label>
        <input id="cloud-email-code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="Código de verificación">
        <div class="cloud-actions">
          <button id="cloud-verify-email">Validar correo</button>
          <button id="cloud-resend-code" class="secondary">Reenviar código</button>
        </div>
      </section>
      <section id="cloud-authenticator-enroll" class="cloud-hidden">
        <p class="cloud-note">Escanea el código QR con Microsoft Authenticator. Si no puedes escanearlo, captura la clave manual.</p>
        <img id="cloud-authenticator-qr" class="cloud-qr" alt="Código QR para Microsoft Authenticator">
        <label for="cloud-authenticator-secret">Clave manual</label>
        <input id="cloud-authenticator-secret" readonly>
        <label for="cloud-authenticator-enroll-code">Código de 6 dígitos de Microsoft Authenticator</label>
        <input id="cloud-authenticator-enroll-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000">
        <button id="cloud-verify-enrollment">Confirmar Authenticator</button>
      </section>
      <section id="cloud-authenticator-challenge" class="cloud-hidden">
        <label for="cloud-authenticator-code">Código de Microsoft Authenticator</label>
        <input id="cloud-authenticator-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000">
        <button id="cloud-verify-authenticator">Verificar y entrar</button>
      </section>
      <section id="cloud-choice" class="cloud-hidden">
        <div id="cloud-choice-details" class="cloud-note"></div>
        <div class="cloud-actions">
          <button id="cloud-use-cloud">Usar datos de la nube</button>
          <button id="cloud-upload-local" class="secondary">Subir datos de este navegador</button>
        </div>
        <button id="cloud-download-backup" class="secondary">Descargar respaldo local</button>
      </section>
      <section id="cloud-ready" class="cloud-hidden">
        <p class="cloud-note">Sesión activa. Se sincroniza cada cambio guardado en el panel.</p>
        <button id="cloud-enter">Abrir panel</button>
      </section>
      <div class="cloud-actions">
        <button id="cloud-retry" class="secondary cloud-hidden">Reintentar conexión</button>
      </div>
      <p class="cloud-note">Acceso en dos pasos: código al correo autorizado y código temporal de Microsoft Authenticator.</p>
    </section>`;
  document.body.appendChild(gate);

  const $ = id => document.getElementById(id);
  let client, email = '', cloudVersion = null;
  let sessionLoaded = false, pendingFactorId = '', pendingChallengeId = '';
  let cloudReady = false, syncPaused = false, saveTimer = null;
  const setError = text => { $('cloud-error').textContent = text || ''; };
  const setStatus = text => {
    window.dispatchEvent(new CustomEvent('aquanova-cloud-status', { detail: { status: text } }));
    let badge = $('cloud-status');
    if (!badge) {
      badge = document.createElement('div'); badge.id = 'cloud-status';
      badge.innerHTML = '<span id="cloud-status-text"></span><button id="cloud-account"></button><button id="cloud-logout">Salir</button>';
      document.body.appendChild(badge);
      $('cloud-logout').onclick = async () => { await client.auth.signOut(); lockPanel(); showLogin('Sesión cerrada.'); };
      $('cloud-account').onclick = () => { setError(''); $('cloud-title').textContent = 'Cuenta conectada'; $('cloud-message').textContent = `Sesión: ${email}. Tus cambios se guardan en la base compartida.`; gate.hidden = false; document.documentElement.classList.add('cloud-pending'); };
    }
    $('cloud-status-text').textContent = text;
    $('cloud-account').textContent = email;
  };
  function lockPanel() {
    window.aquaNovaCurrentEmail = '';
    window.aquaNovaIsOwner = false;
    window.dispatchEvent(new CustomEvent('aquanova-auth-change'));
    cloudReady = false;
    if ($('cloud-status')) $('cloud-status').remove();
    gate.hidden = false;
    document.documentElement.classList.add('cloud-pending');
  }
  async function unlockPanel() {
    let isOwner = false;
    try {
      const { data, error } = await client.rpc('aqua_nova_is_owner');
      if (error) throw error;
      isOwner = data === true;
    } catch (e) {
      setError(`No se pudo validar el perfil propietario: ${e.message || e}`);
    }
    cloudReady = true;
    window.aquaNovaCurrentEmail = email;
    window.aquaNovaIsOwner = isOwner;
    window.dispatchEvent(new CustomEvent('aquanova-auth-change', { detail: { email, isOwner } }));
    gate.hidden = true;
    document.documentElement.classList.remove('cloud-pending');
    setStatus('Nube conectada');
  }
  function showLogin(message = '') {
    $('cloud-title').textContent = 'Iniciar sesión';
    $('cloud-message').textContent = message || 'Escribe tu correo autorizado. Después valida el correo y Microsoft Authenticator.';
    $('cloud-login').classList.remove('cloud-hidden');
    $('cloud-email-code-step').classList.add('cloud-hidden');
    $('cloud-authenticator-enroll').classList.add('cloud-hidden');
    $('cloud-authenticator-challenge').classList.add('cloud-hidden');
    $('cloud-choice').classList.add('cloud-hidden'); $('cloud-ready').classList.add('cloud-hidden');
    $('cloud-retry').classList.add('cloud-hidden'); setError(''); gate.hidden = false;
  }
  function showEmailCodeStep() {
    $('cloud-title').textContent = 'Revisa tu correo';
    $('cloud-message').textContent = `Enviamos un código de verificación a ${email}.`;
    $('cloud-login').classList.add('cloud-hidden'); $('cloud-email-code-step').classList.remove('cloud-hidden');
    $('cloud-authenticator-enroll').classList.add('cloud-hidden'); $('cloud-authenticator-challenge').classList.add('cloud-hidden');
    $('cloud-choice').classList.add('cloud-hidden'); $('cloud-ready').classList.add('cloud-hidden'); setError(''); gate.hidden = false;
    $('cloud-email-code').focus();
  }
  function showAuthenticatorEnrollment(totp) {
    $('cloud-title').textContent = 'Configura Microsoft Authenticator';
    $('cloud-message').textContent = 'Agrega AQUA NOVA a la aplicación y confirma con el código temporal.';
    $('cloud-login').classList.add('cloud-hidden'); $('cloud-email-code-step').classList.add('cloud-hidden');
    $('cloud-authenticator-challenge').classList.add('cloud-hidden'); $('cloud-authenticator-enroll').classList.remove('cloud-hidden');
    $('cloud-authenticator-qr').src = totp.qr_code;
    $('cloud-authenticator-secret').value = totp.secret;
    $('cloud-choice').classList.add('cloud-hidden'); $('cloud-ready').classList.add('cloud-hidden'); setError(''); gate.hidden = false;
    document.documentElement.classList.add('cloud-pending');
    $('cloud-authenticator-enroll-code').focus();
  }
  function showAuthenticatorChallenge() {
    $('cloud-title').textContent = 'Verifica tu identidad';
    $('cloud-message').textContent = 'Escribe el código de 6 dígitos que muestra Microsoft Authenticator.';
    $('cloud-login').classList.add('cloud-hidden'); $('cloud-email-code-step').classList.add('cloud-hidden');
    $('cloud-authenticator-enroll').classList.add('cloud-hidden'); $('cloud-authenticator-challenge').classList.remove('cloud-hidden');
    $('cloud-choice').classList.add('cloud-hidden'); $('cloud-ready').classList.add('cloud-hidden'); setError(''); gate.hidden = false;
    document.documentElement.classList.add('cloud-pending');
    $('cloud-authenticator-code').focus();
  }
  function friendlyAuthError(error) {
    const message = error?.message || String(error || 'Error desconocido.');
    if (/rate limit|too many requests/i.test(message)) return 'Supabase limitó los correos después de varios intentos. Espera antes de pedir otro código; el aviso corresponde al límite de envío, no a Microsoft Authenticator.';
    return message;
  }
  function authRedirectUrl() {
    if (location.protocol === 'file:') throw new Error('Abre el panel desde su dirección HTTPS para continuar.');
    const redirect = new URL(location.href); redirect.search = ''; redirect.hash = '';
    return redirect.toString();
  }
  async function sendEmailCode() {
    setError('');
    const entered = $('cloud-email').value.trim().toLowerCase();
    if (!entered || !entered.includes('@')) { setError('Escribe un correo válido.'); return; }
    email = entered;
    $('cloud-send-code').disabled = true;
    try {
      const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: authRedirectUrl() } });
      if (error) throw error;
      showEmailCodeStep();
    } catch (error) { setError(`No se pudo enviar el código: ${friendlyAuthError(error)}`); }
    finally { $('cloud-send-code').disabled = false; }
  }
  async function verifyEmailCode() {
    setError('');
    const token = $('cloud-email-code').value.replace(/\s/g, '');
    if (!/^\d{6,8}$/.test(token)) { setError('Escribe el código numérico que recibiste por correo.'); return; }
    $('cloud-verify-email').disabled = true;
    try {
      const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' });
      if (error) throw error;
      $('cloud-email-code').value = '';
      if (data.session) await startSession(data.session);
    } catch (error) { setError(`No se pudo validar el correo: ${friendlyAuthError(error)}`); }
    finally { $('cloud-verify-email').disabled = false; }
  }
  async function prepareAuthenticator(session) {
    const { data: aal, error: aalError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalError) throw aalError;
    if (aal.currentLevel === 'aal2') { await loadAndReconcile(); return; }
    const { data: factors, error: factorsError } = await client.auth.mfa.listFactors();
    if (factorsError) throw factorsError;
    const verified = (factors.totp || []).find(factor => factor.status === 'verified');
    if (verified) {
      pendingFactorId = verified.id;
      const { data, error } = await client.auth.mfa.challenge({ factorId: pendingFactorId });
      if (error) throw error;
      pendingChallengeId = data.id;
      showAuthenticatorChallenge();
      return;
    }
    const unverified = (factors.totp || []).find(factor => factor.status === 'unverified');
    if (unverified) {
      const { error } = await client.auth.mfa.unenroll({ factorId: unverified.id });
      if (error) throw error;
    }
    const { data, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Microsoft Authenticator' });
    if (error) throw error;
    pendingFactorId = data.id;
    showAuthenticatorEnrollment(data.totp);
  }
  async function startSession(session) {
    if (!session || sessionLoaded) return;
    sessionLoaded = true;
    email = (session.user.email || '').toLowerCase();
    try { await prepareAuthenticator(session); }
    catch (error) { sessionLoaded = false; setError(`No se pudo preparar Microsoft Authenticator: ${friendlyAuthError(error)}`); }
  }
  async function verifyAuthenticator(enrolling) {
    setError('');
    const input = enrolling ? $('cloud-authenticator-enroll-code') : $('cloud-authenticator-code');
    const code = input.value.replace(/\s/g, '');
    if (!/^\d{6}$/.test(code) || !pendingFactorId) { setError('Escribe el código actual de 6 dígitos.'); return; }
    const button = enrolling ? $('cloud-verify-enrollment') : $('cloud-verify-authenticator');
    button.disabled = true;
    try {
      let challengeId = enrolling ? '' : pendingChallengeId;
      if (enrolling) {
        const { data, error } = await client.auth.mfa.challenge({ factorId: pendingFactorId });
        if (error) throw error;
        challengeId = data.id;
      } else if (!challengeId) {
        const { data, error } = await client.auth.mfa.challenge({ factorId: pendingFactorId });
        if (error) throw error;
        challengeId = data.id;
      }
      const { error } = await client.auth.mfa.verify({ factorId: pendingFactorId, challengeId, code });
      if (error) throw error;
      input.value = '';
      pendingFactorId = '';
      pendingChallengeId = '';
      sessionLoaded = true;
      await loadAndReconcile();
    } catch (error) { setError(`No se pudo verificar Authenticator: ${friendlyAuthError(error)}`); }
    finally { button.disabled = false; }
  }
  function localData() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { return null; }
  }
  function hasRecords(d) {
    if (!d || typeof d !== 'object') return false;
    return ['orders','payments','expenses','wholesaleClients','invoices','remissions','logs','taxPayments','monthlyClosings'].some(k => Array.isArray(d[k]) && d[k].length) || Object.keys(d.customers || {}).length > 0 || Object.keys(d.priceTiers || {}).length > 0;
  }
  function counts(d) {
    const v = d || {};
    return `Pedidos: ${(v.orders || []).length} · clientes: ${Object.keys(v.customers || {}).length} · notas: ${(v.remissions || []).length} · bitácoras: ${(v.logs || []).length} · cierres: ${(v.monthlyClosings || []).length}`;
  }
  function stable(value) {
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
    return JSON.stringify(value);
  }
  function applyCloud(payload) {
    syncPaused = true;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload || {}));
    syncPaused = false;
    if (typeof window.renderAll === 'function') window.renderAll();
  }
  function showReady() {
    $('cloud-title').textContent = 'Datos sincronizados';
    $('cloud-message').textContent = 'Tu sesión de correo está activa y el panel puede guardar cambios en la base compartida.';
    $('cloud-ready').classList.remove('cloud-hidden'); $('cloud-login').classList.add('cloud-hidden'); $('cloud-email-code-step').classList.add('cloud-hidden'); $('cloud-authenticator-enroll').classList.add('cloud-hidden'); $('cloud-authenticator-challenge').classList.add('cloud-hidden'); $('cloud-choice').classList.add('cloud-hidden');
    gate.hidden = false;
    $('cloud-enter').onclick = unlockPanel;
  }
  async function updateCloud(payload, version) {
    setStatus('Guardando en la nube…');
    const { data, error } = await client.from(TABLE).update({ payload }).eq('business_key', BUSINESS_KEY).eq('version', version).select('version').maybeSingle();
    if (error) throw error;
    if (!data) return false;
    cloudVersion = data.version;
    setStatus('Guardado en la nube');
    return true;
  }
  async function refreshCloudRow() {
    const { data, error } = await client.from(TABLE).select('payload,version,updated_at').eq('business_key', BUSINESS_KEY).single();
    if (error) throw error;
    return data;
  }
  async function listPublicOrderRequests() {
    if (!cloudReady) throw new Error('Primero inicia sesión con Microsoft Authenticator.');
    const { data, error } = await client.from('aqua_nova_order_requests')
      .select('id,created_at,name,phone,quantity,address,delivery_date,schedule,notes')
      .is('imported_at', null)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  async function importPublicOrderRequest(requestId) {
    if (!cloudReady) throw new Error('Primero inicia sesión con Microsoft Authenticator.');
    const saved = await flushCloudSave();
    if (!saved) throw new Error('Resuelve la sincronización pendiente del ERP antes de importar pedidos.');
    const localSnapshot = stable(localData() || {});
    const { data, error } = await client.rpc('aqua_nova_import_public_order', { p_request_id: requestId });
    if (error) throw error;
    const latest = await refreshCloudRow();
    cloudVersion = latest.version;
    const local = localData() || {};
    if (stable(local) !== localSnapshot) {
      cloudReady = false;
      showDataChoice(local, latest.payload || {}, latest, true);
      $('cloud-title').textContent = 'El ERP cambió durante la importación';
      $('cloud-message').textContent = 'El pedido web ya se guardó. Elige la versión compartida para conservarlo junto con los cambios recientes.';
      throw new Error('El pedido web se guardó en la nube. Confirma “Usar datos de la nube” para verlo en el panel.');
    }
    applyCloud(latest.payload || {});
    setStatus('Guardado en la nube');
    return data;
  }
  window.aquaNovaCloud = {
    isReady: () => cloudReady,
    listPublicOrderRequests,
    importPublicOrderRequest
  };
  function showDataChoice(local, cloud, row, both = false) {
    cloudVersion = row.version;
    $('cloud-title').textContent = both ? 'Hay datos en ambos lados' : 'Copiar datos existentes a la nube';
    $('cloud-message').textContent = both ? 'Elige qué copia debe quedar en este navegador y en la base compartida.' : 'Encontré información guardada en este navegador. Elige si quieres subirla a la nube o usar la copia compartida.';
    $('cloud-choice-details').innerHTML = `<strong>Este navegador:</strong> ${counts(local)}<br><strong>Nube:</strong> ${counts(cloud)}<br><br>Subir información transmite pedidos, datos de clientes y registros operativos a tu base AQUA NOVA.`;
    $('cloud-choice').classList.remove('cloud-hidden'); $('cloud-login').classList.add('cloud-hidden'); $('cloud-email-code-step').classList.add('cloud-hidden'); $('cloud-authenticator-enroll').classList.add('cloud-hidden'); $('cloud-authenticator-challenge').classList.add('cloud-hidden'); $('cloud-ready').classList.add('cloud-hidden');
    $('cloud-use-cloud').onclick = () => { applyCloud(cloud); showReady(); };
    $('cloud-upload-local').textContent = both ? 'Reemplazar nube con datos locales' : 'Subir datos locales a la nube';
    $('cloud-upload-local').onclick = async () => {
      $('cloud-upload-local').disabled = true; setError('');
      try {
        const ok = await updateCloud(local || {}, row.version);
        if (!ok) {
          const latest = await refreshCloudRow();
          cloudVersion = latest.version;
          $('cloud-choice-details').innerHTML = `<strong>La nube cambió durante esta operación.</strong><br>${counts(latest.payload)}<br><br>Revisa de nuevo antes de elegir qué copia conservar.`;
          $('cloud-upload-local').disabled = false;
          return;
        }
        showReady();
      } catch (e) { setError(`No se pudo subir la información: ${e.message || e}`); $('cloud-upload-local').disabled = false; }
    };
    $('cloud-download-backup').onclick = () => downloadBackup(local || {});
  }
  function downloadBackup(data) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `AQUA_NOVA_respaldo_${new Date().toISOString().slice(0,10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function loadAndReconcile() {
    $('cloud-title').textContent = 'Revisando datos guardados';
    $('cloud-message').textContent = 'Comparando esta copia del navegador con la base compartida.';
    $('cloud-login').classList.add('cloud-hidden'); $('cloud-email-code-step').classList.add('cloud-hidden'); $('cloud-authenticator-enroll').classList.add('cloud-hidden'); $('cloud-authenticator-challenge').classList.add('cloud-hidden'); $('cloud-choice').classList.add('cloud-hidden'); $('cloud-ready').classList.add('cloud-hidden');
    gate.hidden = false;
    try {
      const row = await refreshCloudRow(); cloudVersion = row.version;
      const local = localData(), cloud = row.payload || {};
      const localHas = hasRecords(local), cloudHas = hasRecords(cloud);
      if (localHas && cloudHas && stable(local) !== stable(cloud)) { showDataChoice(local, cloud, row, true); return; }
      if (localHas && !cloudHas) { showDataChoice(local, cloud, row, false); return; }
      if (cloudHas && !localHas) applyCloud(cloud);
      else if (!localHas && !cloudHas) applyCloud(cloud);
      showReady();
    } catch (e) {
      $('cloud-title').textContent = 'No se pudo leer la base compartida';
      $('cloud-message').textContent = 'La sesión puede estar activa, pero no se logró leer AQUA_NOVA. Revisa conexión y permisos.';
      setError(e.message || String(e)); $('cloud-retry').classList.remove('cloud-hidden');
      $('cloud-retry').onclick = () => loadAndReconcile();
    }
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveLocalToCloud, 900);
  }
  async function saveLocalToCloud() {
    if (!cloudReady || syncPaused) return false;
    const payload = localData() || {};
    try {
      const ok = await updateCloud(payload, cloudVersion);
      if (ok) return true;
      const latest = await refreshCloudRow();
      cloudVersion = latest.version;
      cloudReady = false;
      showDataChoice(payload, latest.payload || {}, latest, hasRecords(latest.payload));
      $('cloud-title').textContent = 'La nube tiene cambios más recientes';
      $('cloud-message').textContent = 'Para evitar perder información, revisa qué versión deseas conservar.';
    } catch (e) { setStatus('Guardado local · nube pendiente'); setError(`No se pudo sincronizar: ${e.message || e}`); }
    return false;
  }
  async function flushCloudSave() {
    clearTimeout(saveTimer);
    return saveLocalToCloud();
  }
  function bootError(message) {
    $('cloud-title').textContent = 'No se pudo iniciar la conexión';
    $('cloud-message').textContent = message;
    setError('El panel necesita conexión al servicio de nube para validar la cuenta.');
    $('cloud-login').classList.add('cloud-hidden'); $('cloud-email-code-step').classList.add('cloud-hidden'); $('cloud-authenticator-enroll').classList.add('cloud-hidden'); $('cloud-authenticator-challenge').classList.add('cloud-hidden'); $('cloud-retry').classList.remove('cloud-hidden');
    $('cloud-retry').onclick = () => location.reload();
  }

  if (!window.supabase || !window.supabase.createClient) {
    bootError('No se cargó la biblioteca de conexión. Revisa internet y vuelve a abrir el archivo.'); return;
  }
  client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  const originalSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function(key, value) {
    originalSetItem.call(this, key, value);
    if (key === STORAGE_KEY && !syncPaused) scheduleSave();
  };
  $('cloud-send-code').onclick = sendEmailCode;
  $('cloud-verify-email').onclick = verifyEmailCode;
  $('cloud-resend-code').onclick = sendEmailCode;
  $('cloud-verify-enrollment').onclick = () => verifyAuthenticator(true);
  $('cloud-verify-authenticator').onclick = () => verifyAuthenticator(false);
  $('cloud-download-backup').onclick = () => downloadBackup(localData() || {});
  $('cloud-email').value = localStorage.getItem('aquaNovaLastEmail') || '';
  $('cloud-email').addEventListener('change', () => localStorage.setItem('aquaNovaLastEmail', $('cloud-email').value.trim().toLowerCase()));
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') { sessionLoaded = false; pendingFactorId = ''; lockPanel(); showLogin('Sesión cerrada.'); }
    if (event === 'SIGNED_IN' && session) setTimeout(() => startSession(session), 0);
  });
  client.auth.getSession().then(({ data, error }) => {
    if (error) throw error;
    if (data.session) startSession(data.session);
    else showLogin();
  }).catch(e => { showLogin(); setError(`Error al revisar la sesión: ${e.message || e}`); });
  window.addEventListener('online', () => { if (cloudReady) scheduleSave(); });
})();
