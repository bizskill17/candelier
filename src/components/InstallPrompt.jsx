import { useEffect, useState } from 'react';
import { imageUrl, settingsApi } from '../api/client';
import icon192 from '../assets/app-icon-192.png';
import icon512 from '../assets/app-icon-512.png';

const DISMISS_KEY = 'candelier.install.dismissedUntil';

export default function InstallPrompt() {
  const [branding, setBranding] = useState({});
  const [installEvent, setInstallEvent] = useState(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    let active = true;
    const refresh = () => settingsApi.branding().then(value => {
      if (active) setBranding(value);
    }).catch(() => {});
    refresh();
    window.addEventListener('candelier:data-changed', refresh);
    return () => { active = false; window.removeEventListener('candelier:data-changed', refresh); };
  }, []);

  useEffect(() => {
    const name = branding.org_name?.trim() || 'Candelier';
    document.title = name;
    const start = ((window.CANDELIER?.basename || '/').replace(/\/+$/, '') || '') + '/';
    const apiBase = window.CANDELIER?.apiBase || '/api/index.php';
    const manifest = new URL(apiBase, window.location.href);
    manifest.search = new URLSearchParams({
      r: 'app-manifest', start,
      icon192: new URL(icon192, window.location.href).pathname,
      icon512: new URL(icon512, window.location.href).pathname,
    }).toString();
    let link = document.querySelector('link[rel="manifest"]');
    if (!link) { link = document.createElement('link'); link.rel = 'manifest'; document.head.appendChild(link); }
    link.href = manifest.href;
    if (branding.logo_path) {
      let favicon = document.querySelector('link[rel="icon"]');
      if (!favicon) { favicon = document.createElement('link'); favicon.rel = 'icon'; document.head.appendChild(favicon); }
      favicon.href = imageUrl(branding.logo_path);
    }
  }, [branding]);

  useEffect(() => {
    const prompt = event => {
      event.preventDefault();
      setInstallEvent(event);
      const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
      let dismissed = 0;
      try { dismissed = Number(localStorage.getItem(DISMISS_KEY)) || 0; } catch {}
      if (!standalone && dismissed < Date.now()) setShow(true);
    };
    const installed = () => { setShow(false); setInstallEvent(null); };
    window.addEventListener('beforeinstallprompt', prompt);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', prompt);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  async function install() {
    if (!installEvent) return;
    const event = installEvent;
    setInstallEvent(null);
    setShow(false);
    try { await event.prompt(); await event.userChoice; } catch {}
  }

  function later() {
    setShow(false);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now() + 7 * 86400000)); } catch {}
  }

  if (!show || !installEvent) return null;
  const name = branding.org_name?.trim() || 'Candelier';
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="install-title" className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
        <h2 id="install-title" className="text-lg font-semibold text-gray-900">Install {name}</h2>
        <p className="mt-2 text-sm text-gray-600">Open the app directly from your device.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={later} className="rounded-lg border border-gray-300 px-4 py-2 text-sm">Later</button>
          <button type="button" onClick={install} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white">Install</button>
        </div>
      </div>
    </div>
  );
}
