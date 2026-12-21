import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './app/App'
import { PwaNotice } from './pwa/PwaNotice'
import { startPwaRegistration } from './pwa/registration'
import './styles/index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Không tìm thấy điểm khởi tạo ứng dụng.')

createRoot(root).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
    <PwaNotice />
  </StrictMode>,
)

startPwaRegistration()
