const form = document.getElementById('form');
const msg = document.getElementById('msg');
const go = document.getElementById('go');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  go.disabled = true;
  showMsg(msg, '');
  try {
    const r = await api('/api/forgot', { method: 'POST', body: { email: form.email.value } });
    showMsg(msg, r.message, true);
  } catch (err) {
    showMsg(msg, err.message);
  }
  go.disabled = false;
});
