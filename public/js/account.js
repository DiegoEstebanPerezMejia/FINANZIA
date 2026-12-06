// Mi cuenta: correo, alertas y nombre de la empresa
(function () {
  const el = (id) => document.getElementById(id);
  const dlg = el('accDlg');

  el('accBtn').onclick = async () => {
    showMsg(el('accMsg'), '');
    try {
      const a = await api('/api/account');
      el('accCompany').value = a.company_name || '';
      el('accEmail').value = a.email || '';
      el('accAlerts').checked = a.alerts_enabled !== false;
      el('accMailNote').hidden = !!a.mail_enabled;
      dlg.showModal();
    } catch (err) { alert(err.message); }
  };
  el('accCancel').onclick = () => dlg.close();
  el('accSave').onclick = async () => {
    const msg = el('accMsg');
    try {
      await api('/api/account', { method: 'PATCH', body: { company_name: el('accCompany').value, email: el('accEmail').value, alerts_enabled: el('accAlerts').checked } });
      const me = window.appState.me;
      if (me) { me.company_name = el('accCompany').value.trim(); el('who').textContent = `${me.company_name} (${me.username})`; }
      showMsg(msg, 'Datos guardados.', true);
    } catch (err) { showMsg(msg, err.message); }
  };
})();
