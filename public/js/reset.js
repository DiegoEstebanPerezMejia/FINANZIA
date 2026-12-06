const form = document.getElementById('form');
const msg = document.getElementById('msg');
const go = document.getElementById('go');
const token = new URLSearchParams(location.search).get('token') || '';

if (!/^[a-f0-9]{64}$/.test(token)) {
  showMsg(msg, 'El enlace no es válido. Solicita uno nuevo desde "¿Olvidaste tu contraseña?".');
  go.disabled = true;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  showMsg(msg, '');
  if (form.password.value !== form.password2.value) return showMsg(msg, 'Las contraseñas no coinciden');
  go.disabled = true;
  try {
    await api('/api/reset', { method: 'POST', body: { token, password: form.password.value } });
    showMsg(msg, 'Contraseña actualizada. Ya puedes iniciar sesión.', true);
    setTimeout(() => { location.href = '/login.html'; }, 1800);
  } catch (err) {
    showMsg(msg, err.message);
    go.disabled = false;
  }
});
