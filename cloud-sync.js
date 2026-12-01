(() => {
  'use strict';

  const SUPABASE_URL = 'https://xocljgjmczyjclngtjlx.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_V8rLKiwKRtrPpp_gLcv2dg_V2E7VfTA';
  const TABLE = 'AQUA_NOVA';
  const BUSINESS_KEY = 'AQUA_NOVA';
  const STORAGE_KEY = 'aquaNovaData';

  const gate = document.createElement('div');
  gate.id = 'cloud-gate';
  gate.innerHTML = `
    <section class="cloud-card" aria-live="polite">
      <div class="cloud-brand">AQUA NOVA · ACCESO SEGURO</div>
      <h1 id="cloud-title">Conectando la base compartida</h1>
      <p id="cloud-message">Los pedidos, clientes, notas, ingresos, gastos y bitácoras se guardarán en la nube.</p>
      <div id="cloud-error" class="cloud-error" role="alert"></div>
      <section id="cloud-login">
        <label for="cloud-email">Correo autorizado</label>
        <input id="cloud-email" type="email" autocomplete="email" placeholder="nombre@correo.com">
        <button id="cloud-send-code">Enviar enlace de acceso</button>
      </section>
      <section id="cloud-factor" class="cloud-hidden">
        <p id="cloud-factor-instructions"></p>
        <img id="cloud-qr" class="cloud-qr cloud-hidden" alt="Código QR para Microsoft Authenticator">
        <p id="cloud-secret" class="cloud-note cloud-hidden"></p>
        <label for="cloud-totp-code">Código de Microsoft Authenticator</label>
        <input id="cloud-totp-code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456">
        <button id="cloud-verify-totp">Verificar código</button>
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
        <p class="cloud-note">Sesión segura activa. Se sincroniza cada cambio guardado en el panel.</p>
        <button id="cloud-enter">Abrir panel</button>
      </section>
      <div class="cloud-actions">
        <button id="cloud-retry" class="secondary cloud-hidden">Reintentar conexión</button>
      </div>
      <p class="cloud-note">Solo las cuentas autorizadas por AQUA NOVA pueden consultar o cambiar los datos. Cada cuenta debe verificar su correo y registrar Microsoft Authenticator.</p>
    </section>`;
  document.body.appendChild(gate);

  const $ = id => document.getElementById(id);
  let client, email = '', factorId = '', challengeId = '', factorMode = '', cloudVersion = null;
  let cloudReady = false, syncPaused = false, saveTimer = null;
  const setError = text => { $('cloud-error').textContent = text || ''; };
  const setStatus = text => {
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
  const showOnly = id => ['cloud-login','cloud-factor','cloud-choice','cloud-ready'].forEach(x => $(x).classList.toggle('cloud-hidden', x !== id));
  function lockPanel() {
    cloudReady = false;
    if ($('cloud-status')) $('cloud-status').remove();
    gate.hidden = false;
    document.documentElement.classList.add('cloud-pending');
  }
  function unlockPanel() {
    cloudReady = true;
    gate.hidden = true;
    document.documentElement.classList.remove('cloud-pending');
    setStatus('Nube conectada');
  }
  function showLogin(message = '') {
    $('cloud-title').textContent = 'Iniciar sesión';
    $('cloud-message').textContent = message || 'Te enviaremos un enlace por correo para validar el acceso. Después registrarás o confirmarás Microsoft Authenticator.';
    $('cloud-login').classList.remove('cloud-hidden');
    $('cloud-factor').classList.add('cloud-hidden'); $('cloud-choice').classList.add('cloud-hidden'); $('cloud-ready').classList.add('cloud-hidden');
    $('cloud-retry').classList.add('cloud-hidden'); setError(''); gate.hidden = false;
  }
  function localData() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { return null; }
  }
  function hasRecords(d) {
    if (!d || typeof d !== 'object') return false;
    return ['orders','payments','expenses','wholesaleClients','invoices','remissions','logs'].some(k => Array.isArray(d[k]) && d[k].length) || Object.keys(d.customers || {}).length > 0;
  }
  function counts(d) {
    const v = d || {};
    return `Pedidos: ${(v.orders || []).length} · clientes: ${Object.keys(v.customers || {}).length} · notas: ${(v.remissions || []).length} · bitácoras: ${(v.logs || []).length}`;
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
    $('cloud-message').textContent = 'Tu sesión tiene segundo factor y el panel puede guardar cambios en la base compartida.';
    $('cloud-ready').classList.remove('cloud-hidden'); $('cloud-login').classList.add('cloud-hidden'); $('cloud-factor').classList.add('cloud-hidden'); $('cloud-choice').classList.add('cloud-hidden');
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
  function showDataChoice(local, cloud, row, both = false) {
    cloudVersion = row.version;
    $('cloud-title').textContent = both ? 'Hay datos en ambos lados' : 'Copiar datos existentes a la nube';
    $('cloud-message').textContent = both ? 'Elige qué copia debe quedar en este navegador y en la base compartida.' : 'Encontré información guardada en este navegador. Elige si quieres subirla a la nube o usar la copia compartida.';
    $('cloud-choice-details').innerHTML = `<strong>Este navegador:</strong> ${counts(local)}<br><strong>Nube:</strong> ${counts(cloud)}<br><br>Subir información transmite pedidos, datos de clientes y registros operativos a tu base AQUA NOVA.`;
    $('cloud-choice').classList.remove('cloud-hidden'); $('cloud-login').classList.add('cloud-hidden'); $('cloud-factor').classList.add('cloud-hidden'); $('cloud-ready').classList.add('cloud-hidden');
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
    $('cloud-login').classList.add('cloud-hidden'); $('cloud-factor').classList.add('cloud-hidden'); $('cloud-choice').classList.add('cloud-hidden'); $('cloud-ready').classList.add('cloud-hidden');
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
  async function requireSecondFactor(session) {
    email = (session.user.email || '').toLowerCase();
    const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError) throw assuranceError;
    if (assurance.currentLevel === 'aal2') { await loadAndReconcile(); return; }
    const { data: listed, error: listError } = await client.auth.mfa.listFactors();
    if (listError) throw listError;
    const verified = (listed.totp || []).find(f => f.status === 'verified');
    if (verified) {
      factorId = verified.id; factorMode = 'verify';
      $('cloud-factor-instructions').textContent = 'Escribe el código temporal que aparece en Microsoft Authenticator.';
      $('cloud-qr').classList.add('cloud-hidden'); $('cloud-secret').classList.add('cloud-hidden');
    } else {
      const pending = (listed.totp || []).find(f => f.status !== 'verified');
      if (pending) await client.auth.mfa.unenroll({ factorId: pending.id });
      const { data: enrolled, error: enrollError } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Microsoft Authenticator' });
      if (enrollError) throw enrollError;
      factorId = enrolled.id; factorMode = 'enroll';
      $('cloud-factor-instructions').textContent = 'Escanea este QR desde Microsoft Authenticator. Luego escribe el código de seis dígitos para activar la verificación.';
      $('cloud-qr').src = enrolled.totp.qr_code; $('cloud-qr').classList.remove('cloud-hidden');
      $('cloud-secret').textContent = `Si no puedes escanear el QR, agrega esta clave manualmente: ${enrolled.totp.secret}`;
      $('cloud-secret').classList.remove('cloud-hidden');
    }
    $('cloud-title').textContent = factorMode === 'enroll' ? 'Configurar Microsoft Authenticator' : 'Verificación en dos pasos';
    $('cloud-message').textContent = `Cuenta: ${email}`;
    $('cloud-login').classList.add('cloud-hidden'); $('cloud-factor').classList.remove('cloud-hidden'); $('cloud-choice').classList.add('cloud-hidden'); $('cloud-ready').classList.add('cloud-hidden');
    $('cloud-verify-totp').onclick = verifyTotp;
  }
  async function verifyTotp() {
    setError('');
    const code = $('cloud-totp-code').value.replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) { setError('Escribe los seis dígitos de la aplicación.'); return; }
    $('cloud-verify-totp').disabled = true;
    try {
      const { data: challenge, error: challengeError } = await client.auth.mfa.challenge({ factorId });
      if (challengeError) throw challengeError;
      challengeId = challenge.id;
      const { error } = await client.auth.mfa.verify({ factorId, challengeId, code });
      if (error) throw error;
      await loadAndReconcile();
    } catch (e) { setError(`No se pudo verificar el código: ${e.message || e}`); }
    finally { $('cloud-verify-totp').disabled = false; }
  }
  async function sendEmailCode() {
    setError('');
    const entered = $('cloud-email').value.trim().toLowerCase();
    if (!entered || !entered.includes('@')) { setError('Escribe un correo válido.'); return; }
    if (location.protocol === 'file:') { setError('Este archivo aún está abierto localmente. Primero hay que publicarlo en una dirección HTTPS para que el enlace seguro regrese al panel.'); return; }
    email = entered; $('cloud-send-code').disabled = true;
    try {
      const redirect = new URL(location.href); redirect.search = ''; redirect.hash = '';
      const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: redirect.toString() } });
      if (error) throw error;
      $('cloud-message').textContent = `Enviamos un enlace a ${email}. Ábrelo en el mismo navegador donde usas AQUA NOVA; volverás al panel y después confirmarás Microsoft Authenticator.`;
    } catch (e) { setError(`No se pudo enviar el enlace: ${e.message || e}`); }
    finally { $('cloud-send-code').disabled = false; }
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveLocalToCloud, 900);
  }
  async function saveLocalToCloud() {
    if (!cloudReady || syncPaused) return;
    const payload = localData() || {};
    try {
      const ok = await updateCloud(payload, cloudVersion);
      if (ok) return;
      const latest = await refreshCloudRow();
      cloudVersion = latest.version;
      cloudReady = false;
      showDataChoice(payload, latest.payload || {}, latest, hasRecords(latest.payload));
      $('cloud-title').textContent = 'La nube tiene cambios más recientes';
      $('cloud-message').textContent = 'Para evitar perder información, revisa qué versión deseas conservar.';
    } catch (e) { setStatus('Guardado local · nube pendiente'); setError(`No se pudo sincronizar: ${e.message || e}`); }
  }
  function bootError(message) {
    $('cloud-title').textContent = 'No se pudo iniciar la conexión';
    $('cloud-message').textContent = message;
    setError('El panel necesita conexión al servicio de nube para validar la cuenta.');
    $('cloud-login').classList.add('cloud-hidden'); $('cloud-retry').classList.remove('cloud-hidden');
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
  $('cloud-download-backup').onclick = () => downloadBackup(localData() || {});
  $('cloud-email').value = localStorage.getItem('aquaNovaLastEmail') || '';
  $('cloud-email').addEventListener('change', () => localStorage.setItem('aquaNovaLastEmail', $('cloud-email').value.trim().toLowerCase()));
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') { lockPanel(); showLogin('Sesión cerrada.'); }
  });
  client.auth.getSession().then(({ data, error }) => {
    if (error) throw error;
    if (data.session) { email = (data.session.user.email || '').toLowerCase(); requireSecondFactor(data.session).catch(e => { showLogin('Verificación de cuenta necesaria.'); setError(e.message || String(e)); }); }
    else showLogin();
  }).catch(e => { showLogin(); setError(`Error al revisar la sesión: ${e.message || e}`); });
  window.addEventListener('online', () => { if (cloudReady) scheduleSave(); });
})();
