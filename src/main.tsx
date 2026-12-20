import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import 'antd/dist/reset.css'
import { Workbench } from './Workbench'
import './style.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')

const router = createBrowserRouter([{ path: '*', element: <Workbench /> }])
createRoot(root).render(<StrictMode>
  <ConfigProvider locale={zhCN} button={{ autoInsertSpace: false }} theme={{ cssVar: { key: 'workspace' }, token: { colorPrimary: '#365edf', colorText: '#202533', colorTextSecondary: '#60697a',
    colorBorderSecondary: '#e8eaf0', colorBgLayout: '#f7f8fa', borderRadius: 8, borderRadiusLG: 12, controlHeight: 34,
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif' } }}>
    <App><RouterProvider router={router} /></App>
  </ConfigProvider>
</StrictMode>)
