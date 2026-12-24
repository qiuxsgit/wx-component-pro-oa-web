import { expect, it } from 'vitest'
import { editFields, platformArticleInput, platformDraftState, selectedDraftArticles, stageArticle, targetDraftSave, type DraftEntry } from './draftEditing'

const saved: DraftEntry[] = [{ article: { title: '第一篇', content: '<p>正文</p>' } }, { article: { title: '第二篇' } }]

it('keeps the saved source intact when staging an explicit edit', () => {
  const staged = stageArticle(saved, 0, { article: { ...saved[0].article, title: '暂存' } })
  expect(saved.map(entry => entry.article.title)).toEqual(['第一篇', '第二篇'])
  expect(staged.map(entry => entry.article.title)).toEqual(['暂存', '第二篇'])
})

it('uses a single-article patch for existing groups and creates a new group after an append', () => {
  expect(targetDraftSave('opaque-id', 2, 2)).toBe('update')
  expect(targetDraftSave('opaque-id', 2, 3)).toBe('copy')
  expect(targetDraftSave(undefined, 0, 2)).toBe('create')
})

it('preserves unchanged original markup and reuses a staged cover ID', () => {
  const previous = { title: '旧标题', content: '<section>正文</section>', thumb_media_id: 'old' }
  const next = { ...previous, title: '新标题', thumb_media_id: 'uploaded' }
  expect(editFields(next, previous)).toEqual({ title: '新标题', thumb_media_id: 'uploaded' })
})

it('sends editable fields without identity or presentation data', () => {
  expect(platformArticleInput({ article: { id: '9007199254740993', title: '', url: 'https://example.test', content: '<p>尚未完成</p>' }, uploadedId: '12' }))
    .toEqual({ title: '', content: '<p>尚未完成</p>', cover_asset_id: '12' })
  expect(editFields({ cover_asset_id: 'new' }, { cover_asset_id: 'old' })).toEqual({ cover_asset_id: 'new' })
})

it('excludes article type and publication fields from single-article writes', () => {
  expect(platformArticleInput({ article: {
    id: '15', article_type: 'newspic', title: '旧稿', article_url: 'https://example.test/published',
  } })).toEqual({ title: '旧稿' })
})

it('uses exact pushed revision and locks confirmed or unverified releases', () => {
  expect(platformDraftState({ id: '12', articles: [], revision: 'latest', pushed_revision: 'older' })).toEqual({ pushed: false, locked: false })
  expect(platformDraftState({ id: '12', articles: [], revision: 'same', pushed_revision: 'same', wechat_state: 'draft' })).toEqual({ pushed: true, locked: false })
  expect(platformDraftState({ id: '12', articles: [], revision: 'same', pushed_revision: 'same', locked: true })).toEqual({ pushed: true, locked: true })
})

it('selects all copyable articles by default and preserves original order when choosing a subset', () => {
  const articles = [{ id: '14' }, { id: '28' }, { id: '7' }]
  expect(selectedDraftArticles(articles)).toEqual(['14', '28', '7'])
  expect(selectedDraftArticles(articles, ['7', '14'])).toEqual(['14', '7'])
})

it('编辑器没有直接发布入口，微信稿执行时不会冻结平台新稿', async () => {
  const { default: source } = await import('./DraftEditor.tsx?raw')
  expect(source).not.toMatch(/提交微信发布|\/publish-jobs/)
  for (const wechat_state of ['publishing', 'publish_unknown', 'published']) {
    expect(platformDraftState({ id: '12', articles: [], revision: 'latest', pushed_revision: 'older', wechat_state }).locked).toBe(false)
  }
})

it('只提交相对本篇原版本改变的字段，保留显式清空', () => {
  const original = { id: '42', article_revision: 'v1', title: '原题', content: '<section>旧正文</section>', digest: '原摘要' }
  expect(platformArticleInput({ article: { ...original, title: '新题', digest: '' }, original })).toEqual({ title: '新题', digest: '' })
})
