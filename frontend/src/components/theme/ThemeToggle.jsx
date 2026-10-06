import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getTheme, toggleTheme } from '../../theme';

function ThemeToggle() {
  const [theme, setTheme] = useState(getTheme);

  useEffect(() => {
    const sync = () => setTheme(getTheme());
    window.addEventListener('fb-theme', sync);
    return () => window.removeEventListener('fb-theme', sync);
  }, []);

  const dark = theme === 'dark';

  return (
    <button
      type="button"
      className="fb-theme-toggle"
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={dark}
      onClick={() => {
        const next = toggleTheme();
        setTheme(next);
        window.dispatchEvent(new Event('fb-theme'));
      }}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

export default ThemeToggle;
