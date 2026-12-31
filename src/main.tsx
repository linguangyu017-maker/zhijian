import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

// The desktop app can start offline with its system font stack.
if (!window.zhijian) {
  const font = document.createElement('link')
  font.rel = 'stylesheet'
  font.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;600;700&display=swap'
  font.media = 'print'
  font.onload = () => { font.media = 'all' }
  document.head.appendChild(font)
}

createRoot(document.getElementById('root')!).render(<App />)
