const pages = [
  { key: 'log', label: 'Logs', href: '/pages/apps/log.html', icon: 'notebook' },
  { key: 'journal', label: 'Journal Presets', href: '/pages/apps/journal-list.html', icon: 'sliders-horizontal' },
  { key: 'trade', label: 'Trade', href: '/pages/apps/trade.html' },
  { key: 'transaction', label: 'Transaction', href: '/pages/apps/transaction.html' },
  { key: 'hayday', label: 'Hay Day', href: '/pages/apps/hayday.html' },
  { key: 'tool', label: 'Tool', href: '/pages/apps/tool.html' },
];
const DEFAULT_THEME = 'default';
let moduleSettingsVersion = 0;
let useThemeNow = false;
let selectedTheme = DEFAULT_THEME;

function conceptIconMarkup(icon) {
  const paths = {
    notebook: '<path d="M4 2.5h11.5A2.5 2.5 0 0 1 18 5v16H6.5A2.5 2.5 0 0 1 4 18.5v-16Z" /><path d="M4 6.5h2M4 11h2M4 15.5h2M9 7h5M9 11h5M9 15h3" />',
    'sliders-horizontal': '<line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /><line x1="7" y1="4" x2="7" y2="8" /><line x1="15" y1="10" x2="15" y2="14" /><line x1="11" y1="16" x2="11" y2="20" />',
    'book-open': '<path d="M2.5 5.5A2.5 2.5 0 0 1 5 3h4a3 3 0 0 1 3 3v15a3 3 0 0 0-3-3H5a2.5 2.5 0 0 0-2.5 2.5v-15Z" /><path d="M21.5 5.5A2.5 2.5 0 0 0 19 3h-4a3 3 0 0 0-3 3v15a3 3 0 0 1 3-3h4a2.5 2.5 0 0 1 2.5 2.5v-15Z" />',
  };
  return `<svg class="module-tab-icon" aria-hidden="true" viewBox="0 0 24 24" focusable="false">${paths[icon] || ''}</svg>`;
}

const NIGHT_START_HOUR = 20;
const NIGHT_END_HOUR = 6;
const THEME_STORAGE_KEY = 'lazylog-theme';
const THEMES = ['rose-gold', 'sage-gold', 'denim-rose'];
const THEME_RUNTIME_STYLE_SELECTORS = '.calendar-card, .calendar-links-card, .entry-card, #quick-link-group, .calendar-heading select, .qlink-tooltip, .calendar-card .day-cell';
const THEME_COLORS = {
  'rose-gold': ['#3a2933', '#4a3740', '#654e59', '#92727e', '#a77886', '#8c6370', '#5a3e48', '#c48695', '#a96878', '#754752'],
  'sage-gold': ['#2e3a32', '#3c4b40', '#5a6b5e', '#829386', '#718875', '#5d735f', '#435448', '#b5c58c', '#8ea874', '#657c54'],
  'denim-rose': ['#27384d', '#3b4b5f', '#526275', '#74879a', '#6f8298', '#5d7188', '#3f4d5f', '#b28a9b', '#956d81', '#604756'],
};
const THEME_COLOR_KEYS = ['entry-bg', 'panel-bg', 'control-bg', 'border', 'highlight-start', 'highlight-end', 'highlight-edge', 'selected-start', 'selected-end', 'selected-edge'];
const THEME_PAGE_COLORS = {
  'rose-gold': '#332f2a',
  'sage-gold': '#30332d',
  'denim-rose': '#2b3138',
};

function applyTheme(theme) {
  selectedTheme = theme === DEFAULT_THEME || THEMES.includes(theme) ? theme : DEFAULT_THEME;
  const colors = THEME_COLORS[selectedTheme];
  document.documentElement.dataset.theme = selectedTheme;
  THEMES.forEach((name) => document.documentElement.classList.toggle(`theme-${name}`, name === selectedTheme));
  updateTimeTheme();

  if (!colors) {
    THEME_COLOR_KEYS.forEach((key) => document.documentElement.style.removeProperty(`--night-${key}`));
    document.documentElement.style.removeProperty('--night-page-bg');
    document.querySelectorAll(THEME_RUNTIME_STYLE_SELECTORS).forEach((element) => {
      ['background', 'border-color', 'box-shadow'].forEach((property) => element.style.removeProperty(property));
    });
    return selectedTheme;
  }

  THEME_COLOR_KEYS.forEach((key, index) => document.documentElement.style.setProperty(`--night-${key}`, colors[index]));
  document.documentElement.style.setProperty('--night-page-bg', THEME_PAGE_COLORS[selectedTheme]);

  if (document.documentElement.classList.contains('night-time') || document.documentElement.classList.contains('theme-preview')) {
    const setBackground = (selector, value) => document.querySelectorAll(selector).forEach((element) => {
      element.style.setProperty('background', value, 'important');
      element.style.setProperty('border-color', colors[3], 'important');
    });
    setBackground('.calendar-card, .calendar-links-card', colors[1]);
    setBackground('.entry-card', colors[0]);
    setBackground('#quick-link-group, .calendar-heading select, .qlink-tooltip', colors[2]);
    document.querySelectorAll('.calendar-card .day-cell.selected').forEach((element) => {
      element.style.setProperty('background', `linear-gradient(180deg, ${colors[7]}, ${colors[8]})`, 'important');
      element.style.setProperty('box-shadow', `inset 0 1px 0 rgb(255 255 255 / 32%), 0 3px 0 ${colors[9]}, 0 6px 10px rgb(2 6 23 / 30%)`, 'important');
    });
  }
  return selectedTheme;
}

window.lazylogApplyTheme = applyTheme;

function applyThemeSettings(settings = {}) {
  useThemeNow = settings.useNow === true;
  applyTheme(settings.theme);
  updateTimeTheme();
}

applyTheme(localStorage.getItem(THEME_STORAGE_KEY));

window.addEventListener('lazylog:theme-changed', (event) => {
  applyTheme(event.detail?.theme);
});

window.addEventListener('storage', (event) => {
  if (event.key === THEME_STORAGE_KEY) applyTheme(event.newValue);
});

function updateTimeTheme() {
  const hour = new Date().getHours();
  const isNight = hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR;
  const previewTheme = document.documentElement.classList.contains('theme-preview');
  document.documentElement.classList.toggle('night-time', selectedTheme !== DEFAULT_THEME && (isNight || useThemeNow || previewTheme));
}

window.lazylogUpdateTimeTheme = updateTimeTheme;

updateTimeTheme();
window.setInterval(updateTimeTheme, 60 * 1000);

function renderHeaders(settings = { trade: true, transaction: true }) {
  document.querySelectorAll('[data-shared-header]').forEach((header) => {
    const activePage = header.dataset.activePage;
    const navigation = activePage
      ? `<nav class="module-tabs" aria-label="Module navigation">
          ${pages.filter((page) => settings[page.key] !== false).map((page) => `<a class="module-tab${page.key === activePage ? ' is-active' : ''}" href="${page.href}"${page.key === activePage ? ' aria-current="page"' : ''}>${page.icon ? conceptIconMarkup(page.icon) : ''}<span>${page.label}</span></a>`).join('')}
        </nav>`
      : '';
    const calendarToggle = activePage === 'log'
      ? '<button id="toggle-calendar" class="button secondary mobile-only" type="button">Show calendar</button>'
      : '';

    header.innerHTML = `
      <div class="title-row">
        <div class="title-stack">
          <h1><a href="/" class="no-underline brand-link"><img src="/lazylog-logo.png" alt="" class="brand-icon"><span class="brand-name">LazyLog</span></a></h1>
          ${navigation}
        </div>
        ${calendarToggle}
      </div>
    `;
  });
}

renderHeaders();

window.addEventListener('lazylog:module-settings-changed', (event) => {
  moduleSettingsVersion += 1;
  applyThemeSettings(event.detail);
  renderHeaders(event.detail);
});

const initialSettingsVersion = moduleSettingsVersion;
fetch('/api/tool/module-settings')
  .then((response) => response.ok ? response.json() : Promise.reject(new Error('Unable to load module settings.')))
  .then((settings) => {
    applyThemeSettings(settings);
    if (moduleSettingsVersion === initialSettingsVersion) renderHeaders(settings);
  })
  .catch(() => {
    // Keep all tabs visible if settings cannot be loaded.
  });
