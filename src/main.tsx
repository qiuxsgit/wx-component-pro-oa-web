import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { Workbench } from './Workbench'
import './style.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')

createRoot(root).render(<StrictMode>
  <ConfigProvider locale={zhCN} theme={{ token: { colorPrimary: '#365EDF', borderRadius: 8, controlHeight: 34 } }}>
    <Workbench />
  </ConfigProvider>
</StrictMode>)
