import type { ComponentType } from 'react'
import type { RouteObject } from 'react-router-dom'
import type { Target } from './routes'
import type { View } from './lib/officialContent'

const workbench = () => import('./Workbench')
const operations = () => import('./pages/Operations')
const content = () => import('./pages/officialContent/ContentPage')

function page(path: Target['page'], load: () => Promise<ComponentType>): RouteObject {
  const lazy = async () => ({ Component: await load() })
  return path === 'overview' ? { index: true, handle: path, lazy } : { path, handle: path, lazy }
}

function tab(path: View, load: () => Promise<ComponentType>): RouteObject {
  return { path, handle: `content/${path}`, lazy: async () => ({ Component: await load() }) }
}

export const routes: RouteObject[] = [{
  hydrateFallbackElement: <div role="status">正在加载…</div>,
  lazy: async () => ({ Component: (await workbench()).Site }),
  children: [
    { index: true, lazy: async () => ({ Component: (await workbench()).Home }) },
    {
      path: 'tenants/:tid/workspace',
      lazy: async () => ({ Component: (await workbench()).WorkspaceLayout }),
      children: [
        { index: true, handle: 'workspace', element: null },
        { path: 'topics', handle: 'workspace/topics', element: null },
        { path: 'calendar', handle: 'workspace/calendar', element: null },
      ],
    },
    {
      path: 'tenants/:tid/authorizers/:appid',
      lazy: async () => ({ Component: (await workbench()).AccountLayout }),
      children: [
        page('editor', async () => (await operations()).EditorPage),
        {
          lazy: async () => ({ Component: (await workbench()).WorkbenchLayout }),
          children: [
            page('overview', async () => (await workbench()).Overview),
            page('access-keys', async () => (await workbench()).KeysPage),
            page('docs', async () => (await import('./pages/Docs')).Docs),
            {
              lazy: async () => ({ Component: (await operations()).Operations }),
              children: [
                page('fans', async () => (await operations()).FansPage),
                page('analytics', async () => (await operations()).AnalyticsPage),
                page('menu', async () => (await operations()).MenuPage),
                page('mini-links', async () => (await operations()).MiniLinksPage),
                page('auto-reply', async () => (await operations()).ReplyPage),
                page('subscription-notices', async () => (await operations()).SubscriptionPage),
                page('template-messages', async () => (await operations()).TemplatePage),
                {
                  path: 'content',
                  lazy: async () => ({ Component: (await content()).ContentLayout }),
                  children: [
                    { index: true, lazy: async () => ({ Component: (await workbench()).NotFound }) },
                    tab('drafts', async () => (await content()).DraftsPage),
                    {
                      lazy: async () => ({ Component: (await content()).CapabilityLayout }),
                      children: [
                        tab('wechat-drafts', async () => (await content()).WeChatDraftsPage),
                        tab('materials', async () => (await content()).MaterialsPage),
                        tab('records', async () => (await content()).RecordsPage),
                        tab('settings', async () => (await content()).SettingsPage),
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    { path: '*', lazy: async () => ({ Component: (await workbench()).NotFound }) },
  ],
}]
