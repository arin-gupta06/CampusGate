import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

const DISMISS_KEY = 'campusgate_pwa_install_dismissed';

export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Already running as an installed standalone PWA
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    if (isStandalone) return;

    if (localStorage.getItem(DISMISS_KEY) === '1') return;

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setVisible(true);
    };

    const handleAppInstalled = () => {
      setVisible(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    // iOS Safari doesn't fire beforeinstallprompt — show subtle Add to Home Screen hint
    const ua = window.navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua);
    const isSafari = /safari/.test(ua) && !/crios|fxios|edgios/.test(ua);
    if (isIos && isSafari) {
      setShowIosHint(true);
      setVisible(true);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (!visible) return null;

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice?.outcome === 'accepted') {
      setVisible(false);
    }
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1');
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Install CampusGate App"
      style={{
        position: 'fixed',
        bottom: '20px',
        left: '20px',
        zIndex: 180,
        maxWidth: '320px',
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-medium)',
        borderRadius: '14px',
        padding: '12px 14px',
        boxShadow: 'var(--shadow-elevated)',
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        color: 'var(--text-main)'
      }}
    >
      <img
        src="/campusgate-icon.png"
        alt="CampusGate"
        style={{
          width: '36px',
          height: '36px',
          borderRadius: '9px',
          objectFit: 'cover',
          flexShrink: 0
        }}
      />

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
          Install CampusGate
        </div>
        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.35 }}>
          {showIosHint
            ? 'Tap Share → Add to Home Screen for app access.'
            : 'Add to your device for faster, standalone access.'}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
        {!showIosHint && (
          <button
            type="button"
            onClick={handleInstall}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 11px',
              borderRadius: '8px',
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-text)',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            <Download size={13} />
            <span>Install</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--text-muted)',
            padding: '4px',
            cursor: 'pointer',
            display: 'flex'
          }}
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

