import { useCallback, useEffect, useRef, useState } from 'react';
import type { Adb } from '@yume-chan/adb';
import {
  connect,
  getDevices,
  readDeviceInfo,
  requestDevice,
  webUsbSupported,
  type DeviceInfo,
} from './adb/connection';
import { installApk } from './adb/install';
import {
  addToBatteryWhitelist,
  clearCrashBuffer,
  collectLaunchDiagnostics,
  enableAccessibility,
  enableNotificationListener,
  forceBindAccessibility,
  getAccessibilityDiagnostics,
  grantAppops,
  grantRuntimePermissions,
  launchApp,
  openAccessibilitySettings,
  openAppInfoSettings,
  waitForAccessibility,
} from './adb/grants';
import { detectClient, type ClientDef } from './clients';
import { detectLang, saveLang, STRINGS, type Lang } from './i18n';
import { detectTheme, saveTheme, type Theme } from './theme';
import './App.css';

// Technical log lines are English; all user-facing UI strings come from i18n.

type Phase = 'idle' | 'working' | 'done' | 'pending' | 'error';

interface StepState {
  status: 'pending' | 'running' | 'ok' | 'warn' | 'error';
  detail?: string;
}

export default function App() {
  const [lang, setLang] = useState<Lang>(detectLang);
  const t = STRINGS[lang];
  const [theme, setTheme] = useState<Theme>(detectTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.title = t.title;
    document.documentElement.lang = lang;
  }, [t.title, lang]);

  const [supported] = useState(webUsbSupported());
  const [adb, setAdb] = useState<Adb | null>(null);
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [apk, setApk] = useState<File | null>(null);
  const [client, setClient] = useState<ClientDef | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [steps, setSteps] = useState<StepState[]>([]);
  const [upload, setUpload] = useState({ done: 0, total: 0 });
  const [log, setLog] = useState<string[]>([]);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  // Map common connection failures to a friendly localized hint;
  // unknown errors fall back to the raw message.
  const formatConnectError = useCallback((e: unknown): string => {
    const raw = String(e);
    if (/already in use|busy/i.test(raw)) return `${t.errDeviceBusy} [${raw}]`;
    return `${t.errConnect}: ${raw}`;
  }, [t]);

  const addLog = useCallback((line: string) => {
    setLog((prev) => [...prev, line]);
  }, []);

  // Copy the whole technical log to the clipboard so a user report arrives
  // with the full diagnostics (crash buffer included), not a hand-picked
  // screenshot. execCommand fallback covers insecure (plain http) contexts
  // where the async clipboard API is unavailable.
  const copyLog = useCallback(async () => {
    const text = log.join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [log]);

  const adbRef = useRef<Adb | null>(null);

  // Reset the install checklist when the APK changes or the phone drops.
  // Without this the previous run's green checkmarks and "Done" banner stay
  // visible for a different APK, which is misleading.
  const resetInstallState = useCallback(() => {
    setSteps([]);
    setPhase('idle');
    setInstallError(null);
    setUpload({ done: 0, total: 0 });
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo(0, logRef.current.scrollHeight);
  }, [log]);

  const pickDevice = useCallback(async () => {
    setConnectError(null);
    try {
      const usbDevice = (await requestDevice()) ?? (await getDevices())[0];
      if (!usbDevice) return;
      const instance = await connect(usbDevice);
      const info = await readDeviceInfo(instance);
      adbRef.current = instance;
      setAdb(instance);
      setDevice(info);
      setConnectError(null);
      addLog(`device connected: ${info.model} (Android ${info.androidVersion})`);
      // WebUSB/ADB link can drop at any time (cable unplugged, debugging
      // turned off, device asleep). `disconnected` settles once; clear the
      // stale connection so the UI does not keep showing the old device.
      void instance.disconnected.then(() => {
        if (adbRef.current !== instance) return; // a newer connection replaced it
        adbRef.current = null;
        setAdb(null);
        setDevice(null);
        setConnectError(t.errDisconnected);
        resetInstallState();
        addLog(t.logDisconnected);
      });
    } catch (e) {
      setConnectError(formatConnectError(e));
      addLog(`connect failed: ${e}`);
    }
  }, [addLog, formatConnectError, resetInstallState, t]);

  const onApkChange = useCallback((file: File | null) => {
    setApk(file);
    if (!file) { setClient(null); resetInstallState(); return; }
    resetInstallState();
    const detected = detectClient(file.name);
    setClient(detected);
    if (detected) {
      addLog(`apk selected: ${file.name} → ${detected.name} (${detected.pkg})`);
    } else {
      addLog(`apk selected: ${file.name} → unknown client`);
    }
  }, [addLog, resetInstallState]);

  const updateStep = (index: number, patch: Partial<StepState>) => {
    setSteps((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  // Enable accessibility, launch, and verify. Safe to call on its own: on some
  // Android builds the service only binds after the app was started once, so a
  // plain retry fixes it without reinstalling the APK.
  const finalize = useCallback(async () => {
    if (!adb || !client) return;
    setPhase('working');
    setInstallError(null);
    let current = 5;
    const setStep = (i: number, status: StepState['status'], detail?: string) => {
      updateStep(i, { status, detail });
    };

    try {
      // Clear the crash buffer first (parity with install.ps1): everything it
      // holds afterwards belongs to THIS session, including a crash from the
      // accessibility bind, which starts the app process before the launch.
      await clearCrashBuffer(adb);
      addLog('crash buffer cleared');

      setStep(current, 'running');
      await enableAccessibility(adb, client);
      setStep(current, 'ok');
      addLog('accessibility settings written');

      // First launch brings the app out of the "stopped" state so the system
      // is willing to bind its accessibility service.
      current = 6;
      setStep(current, 'running');
      let launch = await launchApp(adb, client);
      addLog(`warm-up launch: ${launch.detail}`);

      let bound = await waitForAccessibility(adb, client, 8, 1000);
      if (!bound) {
        addLog('accessibility not bound — forcing settings re-read');
        await forceBindAccessibility(adb, client);
        bound = await waitForAccessibility(adb, client, 8, 1000);
      }
      if (bound) {
        setStep(5, 'ok', t.detailTouchBackOk);
        addLog('accessibility bound (touch-back ready)');
      } else {
        setStep(5, 'warn', t.detailTouchBackWarn);
        addLog('accessibility NOT bound — enable it manually on the phone');
        (await getAccessibilityDiagnostics(adb))
          .split('\n').filter(Boolean).forEach(addLog);
      }

      // If the app died (it needs the bound service), re-apply and relaunch.
      if (!launch.launched || bound) {
        await enableAccessibility(adb, client);
        addLog('re-applying accessibility settings, retrying launch');
        launch = await launchApp(adb, client);
        addLog(`launch retry: ${launch.detail}`);
      }

      if (!launch.launched || !bound) {
        if (!launch.launched) setStep(current, 'error', t.detailLaunchFail);
        // A dead process also explains "accessibility not bound" — pull the
        // crash reason even when the launch itself reported OK.
        const diagnostics = await collectLaunchDiagnostics(adb, client);
        diagnostics.split('\n').filter(Boolean).forEach(addLog);
        addLog('--- end of logcat ---');
      } else {
        setStep(current, 'ok');
        addLog('app process running');
      }

      setPhase(launch.launched && bound ? 'done' : 'pending');
    } catch (e) {
      setStep(current, 'error', String(e));
      setInstallError(String(e));
      setPhase('error');
      addLog(`error: ${e}`);
    }
  }, [adb, client, addLog, t]);

  const run = useCallback(async () => {
    if (!adb || !apk || !client) return;
    setPhase('working');
    setInstallError(null);
    setUpload({ done: 0, total: apk.size });
    setSteps(t.steps.map(() => ({ status: 'pending' as const })));

    const setStep = (i: number, status: StepState['status'], detail?: string) => {
      updateStep(i, { status, detail });
    };

    try {
      // 1. install
      setStep(0, 'running');
      let lastReport = 0;
      await installApk(adb, apk, (p) => {
        // upload progress is bytes streamed; throttle UI updates
        if (p.uploadedBytes - lastReport > 512 * 1024 || p.phase === 'commit') {
          lastReport = p.uploadedBytes;
          setUpload({ done: p.uploadedBytes, total: p.totalBytes });
        }
      });
      setStep(0, 'ok');
      addLog('install: Success (attributed to com.android.vending)');

      // 2. runtime permissions
      setStep(1, 'running');
      const grants = await grantRuntimePermissions(adb, client);
      setStep(1, 'ok', t.detailPermissions(grants.permissionsGranted, grants.permissionsTotal));
      addLog(`permissions granted: ${grants.permissionsGranted}/${grants.permissionsTotal}`);

      // 3. appops
      setStep(2, 'running');
      await grantAppops(adb, client);
      setStep(2, 'ok');
      addLog('appops: usage stats / overlay / write settings / project media — allow');

      // 4. notification listener
      setStep(3, 'running');
      await enableNotificationListener(adb, client);
      setStep(3, 'ok');
      addLog('notification listener enabled');

      // 5. battery whitelist
      setStep(4, 'running');
      await addToBatteryWhitelist(adb, client);
      setStep(4, 'ok');
      addLog('battery whitelist: added');

    } catch (e) {
      const stepIndex = steps.findIndex((s) => s.status === 'running');
      if (stepIndex >= 0) setStep(stepIndex, 'error', String(e));
      setInstallError(String(e));
      setPhase('error');
      addLog(`error: ${e}`);
      return;
    }

    await finalize();
  }, [adb, apk, client, addLog, steps, t, finalize]);

  const pct = upload.total > 0 ? Math.round((upload.done / upload.total) * 100) : 0;

  return (
    <div className="container">
      <header>
        <div className="header-row">
          <div className="kicker">CARBITLINK · YILIAN</div>
          <div className="lang-switch">
            <div className="theme-switch">
              {(['light', 'dark'] as Theme[]).map((th) => (
                <button key={th}
                  className={th === theme ? 'theme active' : 'theme'}
                  title={t.toggleTheme}
                  onClick={() => { setTheme(th); saveTheme(th); }}>
                  {th === 'light' ? '☀' : '🌙'}
                </button>
              ))}
            </div>
            {(['ru', 'en'] as Lang[]).map((l) => (
              <button key={l}
                className={l === lang ? 'lang active' : 'lang'}
                onClick={() => { setLang(l); saveLang(l); }}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <h1>{t.h1}</h1>
        <p className="lead">{t.lead}</p>
      </header>

      {!supported && <div className="banner banner-error">{t.bannerUnsupported}</div>}

      <section className="card">
        <h2>{t.stepPhone}</h2>
        {device ? (
          <div className="device">
            <span className="ok">✔</span> {device.model} · {t.android} {device.androidVersion}
          </div>
        ) : (
          <div>
            <button onClick={pickDevice} disabled={!supported}>
              {t.buttonConnect}
            </button>
            <p className="hint">{t.hintConnect}</p>
            {connectError && (
              <div className="banner banner-error">{connectError}</div>
            )}
          </div>
        )}
      </section>

      <section className="card">
        <h2>{t.stepApk}</h2>
        <input
          type="file"
          accept=".apk"
          onChange={(e) => onApkChange(e.target.files?.[0] ?? null)}
        />
        {apk && (
          <p className="hint">
            {apk.name} · {(apk.size / 1024 / 1024).toFixed(1)} {t.mb}{' '}
            {client
              ? <span className="ok">{t.recognizedAs} {client.name}</span>
              : <span className="warn">{t.notRecognized}</span>}
          </p>
        )}
      </section>

      <section className="card">
        <h2>{t.stepInstall}</h2>
        <button
          className="primary"
          disabled={!adb || !apk || !client || phase === 'working'}
          onClick={run}
        >
          {t.buttonInstall}
        </button>

        {phase === 'working' && upload.total > 0 && (
          <div className="progress">
            <div className="bar"><div style={{ width: `${pct}%` }} /></div>
            <span>{pct}%</span>
          </div>
        )}

        {steps.length > 0 && (
          <ul className="steps">
            {steps.map((s, i) => (
              <li key={i} className={s.status}>
                <span className="mark">
                  {s.status === 'ok' && '✔'}
                  {s.status === 'warn' && '!'}
                  {s.status === 'error' && '✖'}
                  {s.status === 'running' && '…'}
                  {s.status === 'pending' && '·'}
                </span>
                {t.steps[i]}
                {s.detail && <span className="detail"> — {s.detail}</span>}
              </li>
            ))}
          </ul>
        )}

        {phase === 'done' && <div className="banner banner-ok">{t.bannerDone}</div>}
        {phase === 'pending' && (
          <div className="banner banner-warn">
            <div>{t.bannerPending}</div>
            <div className="banner-actions">
              <button className="primary" onClick={finalize}>{t.buttonRetry}</button>
              <button onClick={() => {
                if (adb && client) void openAccessibilitySettings(adb, client);
              }}>
                {t.buttonOpenA11y}
              </button>
              <button onClick={() => {
                if (adb && client) void openAppInfoSettings(adb, client);
              }}>
                {t.buttonAppInfo}
              </button>
            </div>
          </div>
        )}
        {installError && <div className="banner banner-error">{installError}</div>}
      </section>

      <details className="log">
        <summary>
          <span>{t.logSummary}</span>
          <button
            className="log-copy"
            disabled={log.length === 0}
            title={t.logCopy}
            onClick={(e) => { e.preventDefault(); void copyLog(); }}
          >
            {copied ? t.logCopied : t.logCopy}
          </button>
        </summary>
        <div ref={logRef}>
          {log.map((line, i) => <div key={i}>{line}</div>)}
        </div>
      </details>
    </div>
  );
}
