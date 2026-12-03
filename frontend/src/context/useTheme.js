import { createContext, useContext } from 'react'

export const ThemeContext = createContext({
  theme: 'light',
  toggleTheme: () => {},
  isDark: false,
})

export function useTheme() {
  return useContext(ThemeContext)
}
