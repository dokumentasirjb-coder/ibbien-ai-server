import { ref } from 'vue';

const THEME_KEY = 'ibbien_ai_theme';

function readInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

const theme = ref(readInitialTheme());

export function applyTheme(nextTheme) {
  const resolved = nextTheme === 'light' ? 'light' : 'dark';
  theme.value = resolved;
  document.documentElement.setAttribute('data-theme', resolved);
  try {
    localStorage.setItem(THEME_KEY, resolved);
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
}

export function initTheme() {
  applyTheme(readInitialTheme());
}

export function useTheme() {
  function toggleTheme() {
    applyTheme(theme.value === 'dark' ? 'light' : 'dark');
  }

  return {
    theme,
    toggleTheme,
    applyTheme,
  };
}
