// UI strings: Russian and English. Language is auto-selected from the browser
// locale (ru* → Russian, anything else → English); user can override.

export type Lang = 'ru' | 'en';

const STORAGE_KEY = 'carbitlink-web-setup.lang';

// Manual override persists across visits; otherwise fall back to the
// browser's preferred languages list (first entry wins).
export function detectLang(): Lang {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'ru' || saved === 'en') return saved;
  if (typeof navigator === 'undefined') return 'en';
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const l of langs) {
    if (l?.toLowerCase().startsWith('ru')) return 'ru';
    if (l?.toLowerCase().startsWith('en')) return 'en';
  }
  return 'en';
}

export function saveLang(lang: Lang): void {
  localStorage.setItem(STORAGE_KEY, lang);
}

const RU = {
  title: 'Carbitlink/Yilian Web Setup',
  h1: 'Установка приложения через браузер',
  lead: 'Подключите телефон кабелем к этому устройству (компьютер или второй ' +
        'телефон по OTG), включите «Отладку по USB», выберите APK — ' +
        'программа сама установит его и выдаст все права.',
  bannerUnsupported: 'Ваш браузер не поддерживает WebUSB. Откройте страницу в Chrome или Edge на компьютере.',
  stepPhone: '1 · Телефон',
  buttonConnect: 'Подключить телефон',
  hintConnect: 'На телефоне: Настройки → Для разработчиков → Отладка по USB. Затем подтвердите запрос «Разрешить отладку по USB?».',
  android: 'Android',
  stepApk: '2 · APK-файл',
  recognizedAs: '— распознан:',
  notRecognized: '— не удалось распознать (carbitlink / yilian)',
  stepInstall: '3 · Установка',
  buttonInstall: 'Установить и настроить',
  bannerDone: 'Готово! Подключите телефон к магнитоле. Повторный запуск безопасен.',
  bannerPending: 'Приложение установлено, но его сервис доступности не включился. Включите именно этот сервис в Настройки → Спец. возможности (для CarBitLink — «CarBitLink Accessibility», для Yilian — «Yilian Driving Assistant»). Если переключатель неактивен, откройте «О приложении» → меню → «Разрешить ограниченные настройки». Затем нажмите «Повторить запуск».',
  buttonRetry: 'Повторить запуск',
  buttonOpenA11y: 'Открыть нужный сервис',
  buttonAppInfo: 'О приложении',
  detailLaunchFail: 'приложение не запустилось',
  logSummary: 'Технический лог',
  logCopy: 'Копировать лог',
  logCopied: 'Скопировано ✓',
  mb: 'МБ',
  toggleTheme: 'Переключить тему',
  errDeviceBusy: 'Устройство занято другой программой (например, adb на ПК — setup.bat, VS Code и т.п.). Закройте её и нажмите «Подключить телефон» ещё раз.',
  errConnect: 'Не удалось подключиться к телефону',
  errDisconnected: 'Телефон отключился (USB-кабель или отладка по USB). Подключите его заново.',
  logDisconnected: 'device disconnected — connection state reset',
  steps: [
    'Установка APK (атрибуция Play Store)',
    'Разрешения (микрофон, гео, уведомления...)',
    'Спец-доступы (appops)',
    'Доступ к уведомлениям',
    'Белый список батареи',
    'Accessibility (управление с магнитолы)',
    'Запуск приложения',
  ],
  detailTouchBackOk: 'touch-back готов',
  detailTouchBackWarn: 'включите сервис вручную: Настройки → Спец. возможности',
  detailPermissions: (granted: number, total: number) => `${granted}/${total}`,
};

type Dict = typeof RU;

const EN: Dict = {
  title: 'Carbitlink/Yilian Web Setup',
  h1: 'Install the app from your browser',
  lead: 'Connect the phone with a cable to this device (a computer, or another ' +
        'phone via OTG), enable "USB debugging", pick the APK — ' +
        'the app will install it and grant all permissions for you.',
  bannerUnsupported: 'Your browser does not support WebUSB. Open this page in Chrome or Edge on a computer.',
  stepPhone: '1 · Phone',
  buttonConnect: 'Connect phone',
  hintConnect: 'On the phone: Settings → Developer options → USB debugging. Then confirm the "Allow USB debugging?" prompt.',
  android: 'Android',
  stepApk: '2 · APK file',
  recognizedAs: '— recognized:',
  notRecognized: '— unrecognized (carbitlink / yilian)',
  stepInstall: '3 · Install',
  buttonInstall: 'Install and configure',
  bannerDone: 'Done! Connect the phone to the head unit. Re-running is safe.',
  bannerPending: 'The app is installed, but its accessibility service is not enabled. Turn on the correct one in Settings → Accessibility (for CarBitLink: "CarBitLink Accessibility"; for Yilian: "Yilian Driving Assistant"). If the toggle is disabled, open App info → menu → "Allow restricted settings". Then press "Retry launch".',
  buttonRetry: 'Retry launch',
  buttonOpenA11y: 'Open this service',
  buttonAppInfo: 'App info',
  detailLaunchFail: 'app did not start',
  logSummary: 'Technical log',
  logCopy: 'Copy log',
  logCopied: 'Copied ✓',
  mb: 'MB',
  toggleTheme: 'Toggle theme',
  errDeviceBusy: 'The device is used by another program (e.g. adb on the PC — setup.bat, VS Code, etc.). Close it and press "Connect phone" again.',
  errConnect: 'Failed to connect to the phone',
  errDisconnected: 'The phone disconnected (USB cable or USB debugging). Please reconnect it.',
  logDisconnected: 'device disconnected — connection state reset',
  steps: [
    'Install APK (Play Store attribution)',
    'Permissions (microphone, location, notifications...)',
    'Special access (appops)',
    'Notification access',
    'Battery whitelist',
    'Accessibility (head unit control)',
    'Launch the app',
  ],
  detailTouchBackOk: 'touch-back ready',
  detailTouchBackWarn: 'enable the service manually: Settings → Accessibility',
  detailPermissions: (granted: number, total: number) => `${granted}/${total}`,
};

export const STRINGS: Record<Lang, Dict> = { ru: RU, en: EN };
