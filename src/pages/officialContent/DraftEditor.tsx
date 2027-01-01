import { CloseOutlined, EyeOutlined, FullscreenExitOutlined, FullscreenOutlined, MobileOutlined, PlusOutlined, UploadOutlined, UserOutlined, WechatOutlined } from '@ant-design/icons'
import { Alert, Button, Input, Modal, Radio, Space } from 'antd'
import { closeHistory } from '@tiptap/pm/history'
import type { Editor } from '@tiptap/react'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import { api, ApiError, errorText, type ApiPath } from '../../lib/api'
import { authorizerPath, type WeChatAccount, type WorkspaceDetail } from '../../lib/model'
import type { ChatSettingsChange } from '../../lib/officialAi'
import { commentSetting, contentPagePath, contentPath, dateText, deletePlatformArticle, draftAssetURL, draftEditorPath, notifyContent, platformDraftEditorPath, platformDraftPath, previewCover, savePlatformArticle, uploadContentFile, uploadDraftAsset, type Article, type Capabilities, type CommentSetting, type Draft, type PlatformDraft } from '../../lib/officialContent'
import { useRequest } from '../../lib/useRequest'
import { Loading, RequestError, RouteButton, WeChatAccountHeading } from '../../ui'
import { mcpPushRequest } from '../../routes'
import { WorkspaceCredits } from '../../WorkspaceCredits'
import { notifyWorkspaceCredits } from '../../lib/workspaceCredits'
import { ArticleCard, ArticlePreview, ExternalLink } from './ArticleDetail'
import { AiComparison, RewriteModal } from './AiResults'
import { AiPopup } from './AiPopup'
import { AiThinking } from './AiThinking'
import { AiWriting } from './AiWriting'
import { commentFields, settingsChange } from './chatEditing'
import { aiTarget, continuationTarget } from './aiEditor'
import { ConfirmAction } from './ContentActions'
import { DraftLeaveGuard } from './DraftLeaveGuard'
import { contentDetail } from './ContentList'
import { useObjectURL } from './CoverCrop'
import { CoverPicker } from './CoverPicker'
import { ImageGeneration } from './ImageGeneration'
import { ImageSuggestion } from './ImageSuggestion'
import { bodyPlan, readImagePlans, saveImagePlans, type ImagePlan } from './imagePlan'
import { imageCost, pendingImageJob, type ImagePurpose } from './imageJob'
import { slotPosition } from './imageSlot'
import { startImage, useImagePolling } from './useImagePolling'
import { articleIssues, editFields, platformArticleInput, platformDraftState, stageArticle, targetDraftSave, type DraftEntry } from './draftEditing'
import { CopyDraftDialog, WechatDraftStatus } from './PlatformDrafts'
import { DraftPushDialog } from './DraftPushDialog'
import { RichText } from './RichText'
import { aiStageLabel } from './thinkingLine'
import { useAiEditing } from './useAiEditing'
import { DraftDialog } from './Drafts'
import { publishAccess, type PublishAccess } from './publishing'
import { draftReferencePath, type DraftReference } from '../../lib/operations'
import './content.css'
import './publishing.css'

export function OfficialDraftEditor({ workspace, appid }: { workspace: WorkspaceDetail; appid: string }) {
  const [search] = useSearchParams()
  const location = useLocation()
  const mediaID = search.get('media_id') ?? undefined
  const draftID = search.get('draft_id') ?? undefined
  const platform = !!draftID || !mediaID
  const path = contentPath(workspace.tenant_id, appid)
  const canManage = workspace.permissions.includes('oa.content.manage')
  const [account, retryAccount] = useRequest<WeChatAccount>(authorizerPath(workspace.tenant_id, appid))
  const official = account.status === 'success' && account.data.account_type === 1
  const [caps, retryCaps] = useRequest<Capabilities>(official ? `${path}/capabilities` : null)
  const available = caps.status === 'success' && caps.data.draft.available
  // 首次保存只替换地址，沿用当前编辑器及其他篇的本地文件。
  const justCreated = useNavigationType() === 'REPLACE' && draftID && location.state?.createdFrom
  const editorKey = justCreated || (draftID ? 'draft-' + draftID : mediaID ? 'media-' + mediaID : location.key)
  const draftPath = platform ? official && draftID && !justCreated ? platformDraftPath(path, draftID) : null :
    available && mediaID ? contentDetail(path, 'drafts', mediaID) : null
  const [draft, retryDraft] = useRequest<Draft | PlatformDraft>(draftPath, { keepData: true })

  const back = <RouteButton to={contentPagePath(path, platform ? 'drafts' : 'wechat-drafts')}>返回草稿箱</RouteButton>
  const gate = (child: React.ReactNode) => <main className="oa-editor-gate">{child}{back}</main>
  if (!canManage && !draftID) return gate(<Alert type="warning" showIcon title="你没有编辑公众号草稿的权限" />)
  if (account.status === 'error') return gate(<RequestError error={account.error} retry={retryAccount} />)
  if (account.status === 'success' && account.data.account_type !== 1) return gate(<Alert type="warning" showIcon title="此微信账号不支持图文草稿" />)
  if (!platform && caps.status === 'error') return gate(<RequestError error={caps.error} retry={retryCaps} />)
  if (!platform && caps.status === 'success' && !available) return gate(<Alert type="warning" showIcon title="公众号草稿权限不可用" description="请检查微信权限集或重新授权。" />)
  if (account.status !== 'success' || !platform && caps.status !== 'success' || draftPath && draft.status === 'loading') return <Loading />
  if (draftPath && draft.status === 'error') return gate(<RequestError error={draft.error} retry={retryDraft} />)
  const initialDraft = draftPath && draft.status === 'success' ? draft.data : undefined
  if (!platform && initialDraft && 'platform_draft_id' in initialDraft && initialDraft.platform_draft_id) {
    return gate(<RouteButton type="primary" to={platformDraftEditorPath(path, initialDraft.platform_draft_id)}>打开平台稿</RouteButton>)
  }
  if (!platform && initialDraft && 'active_job_id' in initialDraft && initialDraft.active_job_id) {
    return gate(<RouteButton type="primary" to={`${contentPagePath(path, 'records')}?job=${initialDraft.active_job_id}`}>微信草稿已锁定，查看任务</RouteButton>)
  }
  const articleID = draftID && search.get('article_id')
  const match = articleID && initialDraft ? initialDraft.articles.findIndex(a => a.id === articleID) : undefined
  if (match === -1) return gate(<Alert type="warning" showIcon title="文章已移除，请返回文章库重新选择" />)
  const capabilities = caps.status === 'success' ? caps.data : undefined
  return <DraftWorkspace key={`${path}/${editorKey}`} path={path} workspace={workspace} account={account.data} initialDraft={initialDraft}
    initialIndex={match ?? (typeof location.state?.activeIndex === 'number' ? location.state.activeIndex : 0)} platform={platform}
    access={publishAccess(workspace, capabilities)} canPush={available} canAI={canManage && !!capabilities?.ai?.available} />
}

type Delivery = 'preview' | 'publish'
type Exit = 'close' | 'reload'
type Next = number | 'add' | Exit
type InvalidField = 'title' | 'body' | 'cover' | 'source'

const blank = (): DraftEntry => ({ article: {}, localID: crypto.randomUUID() })
const entryKey = (item: DraftEntry) => item.article.id ?? item.localID!
const entriesFrom = (draft?: Draft | PlatformDraft) => draft?.articles?.length ? draft.articles.map((article, i) => ({ article, original: article, localID: 'new-' + i })) : [blank()]

function DraftWorkspace({ path, workspace, initialDraft, initialIndex, account, platform, access, canPush, canAI }: {
  path: ApiPath; workspace: WorkspaceDetail; initialDraft?: Draft | PlatformDraft; initialIndex: number; account: WeChatAccount
  platform: boolean; access: PublishAccess; canPush: boolean; canAI: boolean
}) {
  const { canManage, canPublish, canPreview, canMass } = access
  const [base, setBase] = useState(initialDraft)
  const [entries, setEntries] = useState<DraftEntry[]>(() => entriesFrom(initialDraft))
  const [index, setIndex] = useState(() => Math.max(0, Math.min(initialIndex, entries.length - 1)))
  const [entry, setEntry] = useState<DraftEntry>(entries[index])
  const [generation, setGeneration] = useState(0)
  const [pending, setPending] = useState<Next>()
  const [removeIndex, setRemoveIndex] = useState<number>()
  const [preview, setPreview] = useState<{ html?: string }>()
  const [search, setSearch] = useSearchParams()
  const mcp = mcpPushRequest(search)
  const [push, setPush] = useState<Delivery | 'push'>()
  const [delivery, setDelivery] = useState<Delivery>()
  const [resolve, setResolve] = useState(false)
  const [resolvedMediaID, setResolvedMediaID] = useState('')
  const [copy, setCopy] = useState(false)
  const [pushing, setPushing] = useState(false)
  const imageKey = entryKey(entry)
  const storagePrefix = 'oa:image-links:' + path + '/'
  const recoveryKey = base && 'id' in base ? storagePrefix + base.id : ''
  const [images, setImages] = useState<Record<string, ImagePlan[]>>(() => {
    return recoveryKey ? readImagePlans(recoveryKey) : {}
  })
  const plans = images[imageKey] ?? []
  const submitting = plans.some(plan => plan.submitting)
  useEffect(() => {
    if (recoveryKey) saveImagePlans(recoveryKey, images)
  }, [images, recoveryKey])
  const [imagePurpose, setImagePurpose] = useState<ImagePurpose>()
  const coverPlan = plans.find(plan => plan.purpose === 'cover')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [failure, setFailure] = useState('')
  const [refreshRequired, setRefreshRequired] = useState(false)
  const [cardWarning, setCardWarning] = useState('')
  const [fieldError, setFieldError] = useState<{ field: InvalidField; message: string }>()
  const [editor, setEditor] = useState<Editor | null>(null)
  const [continuePrompt, setContinuePrompt] = useState<string>()
  const [caretPopupVisible, setCaretPopupVisible] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const title = useRef<HTMLTextAreaElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const coverField = useRef<HTMLDivElement>(null)
  const source = useRef<React.ComponentRef<typeof Input.TextArea>>(null)
  const composeSeed = useRef<{ title?: string; digest?: string }>(undefined)
  const navigate = useNavigate()
  const location = useLocation()
  const currentDirty = entry.cover !== entries[index].cover || Object.keys(editFields(entry.article, entries[index].article)).length > 0
  const groupDirty = !platform && (entries.length !== (base?.articles.length ?? 1) || entries.some((item, i) =>
    item.cover || Object.keys(editFields(item.article, base?.articles[i])).length > 0))
  const currentEntries = stageArticle(entries, index, entry)
  const unsaved = currentEntries.map(item => platform && (
    !item.article.id && (!!base || entries.length > 1) || !!item.cover || Object.keys(editFields(item.article, item.original)).length > 0))
  const unsavedCount = unsaved.filter(Boolean).length
  const pendingImages = currentEntries.map(item => images[entryKey(item)]?.some(plan =>
    plan.submitting || plan.requestID || (plan.job && plan.job.state !== 'failed')))
  const hasImageJobs = pendingImages.some(Boolean)
  const dirty = platform ? unsavedCount > 0 : currentDirty || groupDirty
  const currentHasChanges = platform ? unsaved[index] : !!entry.cover || Object.keys(editFields(entry.article, base?.articles[index])).length > 0
  const platformDraft = base && 'id' in base ? base : undefined
  const [reference, retryReference] = useRequest<DraftReference>(
    canManage && platformDraft ? draftReferencePath(account.appid, platformDraft.id) : null, { workspace: workspace.tenant_id })
  const { topic, plan } = reference.status === 'success' ? reference.data : {}
  const { pushed, locked } = platformDraftState(platformDraft)
  const wechatState = platformDraft?.wechat_state
  const pushPending = ['pending', 'unknown', 'pushing', 'publishing', 'publish_unknown'].includes(wechatState ?? '')
  const needsPushReview = ['pending', 'unknown'].includes(wechatState ?? '')
  const needsRepush = ['partial', 'conflict', 'missing', 'failed'].includes(wechatState ?? '')
  const unsupportedArticle = !!entry.article.article_type && entry.article.article_type !== 'news'
  const readOnly = !canManage || locked || unsupportedArticle
  const aiLocked = saving || pushing || readOnly || refreshRequired || !canAI
  const canGenerateImage = !!platformDraft && !!entry.article.id && !readOnly && !saving && !pushing
  const ai = useAiEditing({ path, editor, locked: aiLocked, platform, onCreditActivity: activity => notifyWorkspaceCredits(workspace.tenant_id, activity),
    onImages: suggestImages,
    onCompose: metadata => {
      setEntry(previous => {
        const seed = composeSeed.current
        if (!seed) return previous
        const article = { ...previous.article }
        if (!seed.title?.trim() && seed.title === article.title && metadata.title.trim()) article.title = Array.from(metadata.title.trim()).slice(0, 32).join('')
        if (!seed.digest?.trim() && seed.digest === article.digest && metadata.digest.trim()) article.digest = Array.from(metadata.digest.trim()).slice(0, 128).join('')
        if (metadata.image_hint.trim()) article.image_hint = metadata.image_hint.trim()
        return { ...previous, article }
      })
    },
  })
  const aiState = ai.state
  const aiBusy = ai.chatting || aiState?.status === 'running'
  const caretTarget = aiState?.status === 'running' && aiState.request.operation === 'continue' ? aiState.target : undefined
  const outputPosition = aiState?.outputPosition
  const thinkingAnchor = useCallback(() => {
    if (!editor || !caretTarget || editor.isDestroyed) return
    const state = editor.state
    if (outputPosition === undefined && state.doc !== caretTarget.doc) return
    const position = outputPosition ?? caretTarget.caret ?? caretTarget.to
    const view = editor.view
    const caret = view.coordsAtPos(position)
    const bounds = body.current?.closest('.oa-editor-body')?.getBoundingClientRect()
    const toolbar = body.current?.querySelector('.oa-rich-toolbar')?.getBoundingClientRect()
    if (bounds && (caret.bottom < Math.max(0, toolbar?.bottom ?? bounds.top) || caret.top > Math.min(window.innerHeight, bounds.bottom) ||
      caret.right < Math.max(0, bounds.left) || caret.left > Math.min(window.innerWidth, bounds.right))) return
    const left = view.dom.getBoundingClientRect().left + parseFloat(getComputedStyle(view.dom).paddingLeft)
    return { top: caret.top, bottom: caret.bottom, left }
  }, [editor, caretTarget, outputPosition])
  const localCover = useObjectURL(entry.cover)
  const coverURL = localCover || previewCover(path, entry.article)

  useImagePolling(path, workspace.tenant_id, coverPlan?.job, job => {
    if (coverPlan?.job?.id === job.id) changeImage(coverPlan.id, { job, error: undefined })
  }, error => { if (coverPlan) changeImage(coverPlan.id, { error }) })

  const finishCover = useEffectEvent((asset: string) => {
    if (!coverPlan?.job) return
    setCoverAsset(asset, coverPlan.job.fetch_url)
    setNotice(['已设为封面', imageCost(coverPlan.job), '请保存草稿'].filter(Boolean).join(' · '))
  })
  const completedCover = coverPlan?.job?.state === 'succeeded' ? coverPlan.job.asset_id : undefined
  useEffect(() => {
    if (!completedCover || saving || pushing || readOnly || refreshRequired) return
    const frame = requestAnimationFrame(() => finishCover(completedCover))
    return () => cancelAnimationFrame(frame)
  }, [completedCover, saving, pushing, readOnly, refreshRequired])

  const closing = useRef(false)

  function update(change: Partial<Article>) {
    if (ai.chatting) ai.stop()
    setEntry(previous => ({ ...previous, article: { ...previous.article, ...change } }))
    setNotice('')
    setFieldError(undefined)
  }

  function remountEditor() {
    body.current?.closest('.oa-editor-body')?.scrollTo(0, 0)
    setEditor(null)
    setGeneration(previous => previous + 1)
  }

  function switchTo(next: number, list: DraftEntry[]) {
    ai.reset()
    setContinuePrompt(undefined)
    setImagePurpose(undefined)
    setNotice('')
    setIndex(next)
    setEntry(list[next])
    remountEditor()
    setFieldError(undefined)
    setFailure('')
  }

  function proceed(next: Next, stage = false) {
    setPending(undefined)
    if (next === 'close') {
      ai.stop()
      closing.current = true
      window.close()
      void navigate(contentPagePath(path, platform ? 'drafts' : 'wechat-drafts'), { replace: true })
      return
    }
    if (next === 'reload') {
      if (base) {
        setSaving(true)
        const detail = platformDraft ? platformDraftPath(path, platformDraft.id) : contentDetail(path, 'drafts', base.media_id ?? '')
        void api<Draft | PlatformDraft>(detail).then(loaded => {
          setBase(loaded)
          const list = entriesFrom(loaded)
          setEntries(list)
          switchTo(Math.min(index, list.length - 1), list)
          setRefreshRequired(false)
          setCardWarning('')
          setNotice(platform ? '已重新读取平台草稿' : '已重新读取微信草稿')
        }, cause => setFailure(errorText(cause))).finally(() => setSaving(false))
      }
      return
    }
    const list = stage ? stageArticle(entries, index, entry) : entries
    if (next === 'add') {
      const nextList = [...list, blank()]
      setEntries(nextList)
      switchTo(nextList.length - 1, nextList)
      requestAnimationFrame(() => title.current?.focus())
    } else {
      setEntries(list)
      switchTo(next, list)
    }
  }

  function go(next: Next) {
    if (saving || pushing || submitting || next === index || next === 'add' && (readOnly || entries.length >= 8)) return
    ai.stop()
    const leaving = next === 'close' || next === 'reload'
    if (leaving ? dirty : currentDirty && !platform) setPending(next)
    else proceed(next, platform && !leaving)
  }

  function removeLocal(removed: number) {
    setImages(previous => {
      const remaining = { ...previous }
      delete remaining[entryKey(entries[removed])]
      return remaining
    })
    const list = entries.filter((_, i) => i !== removed)
    setEntries(list)
    setRemoveIndex(undefined)
    if (removed === index) {
      const staged = !platform && base && list.length === base.articles.length ? list.findIndex((item, i) =>
        item.cover || Object.keys(editFields(item.article, base.articles[i])).length > 0) : -1
      switchTo(staged >= 0 ? staged : Math.min(index, list.length - 1), list)
    }
    else if (removed < index) setIndex(index - 1)
  }

  function requestRemove(removed: number) {
    const item = removed === index ? entry : entries[removed]
    if (platform && item.article.id || item.cover || Object.keys(editFields(item.article)).length > 0) setRemoveIndex(removed)
    else removeLocal(removed)
  }

  async function removeArticle(removed: number) {
    const id = entries[removed].article.id
    if (platformDraft && id) {
      const saved = await deletePlatformArticle(path, platformDraft, id)
      setBase(saved)
      notifyContent(path, 'drafts')
    }
    removeLocal(removed)
  }

  function focusInvalid(field: InvalidField) {
    setFocusMode(false)
    requestAnimationFrame(() => {
      const target = field === 'title' ? title.current : field === 'cover' ? coverField.current :
        field === 'body' ? body.current?.querySelector<HTMLElement>('[contenteditable]') ?? body.current : undefined
      if (field === 'source') source.current?.focus()
      target?.focus()
      target?.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' },
        { transform: 'translateX(0)' }], { duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240 })
    })
  }

  function checkRequired(current: DraftEntry[], indices: number[]) {
    for (const i of indices) {
      const invalid = articleIssues(current[i])[0]
      if (!invalid) continue
      if (i !== index) {
        setEntries(current)
        switchTo(i, current)
      }
      setFieldError(invalid)
      focusInvalid(invalid.field)
      return false
    }
    return true
  }

  async function savePlatform(current: DraftEntry[], generate?: ImagePlan) {
    let item = current[index]
    if (item.cover && !item.uploadedId) {
      const uploaded = await uploadDraftAsset(path, item.cover)
      item = { ...item, uploadedId: uploaded.id }
      setEntry(item)
    }
    const article = platformArticleInput(item)
    const beforeID = current.slice(index + 1).find(other => other.article.id)?.article.id
    const saved = await savePlatformArticle(path, platformDraft, article, item.original, beforeID)
    const written = saved.articles.find(other => other.id === saved.saved_article_id)
    if (!written || (item.article.id && item.article.id !== written.id)) throw new ApiError('未能核对保存的文章，请重新读取草稿。', 502)
    notifyContent(path, 'drafts')
    // 回执中的其他篇可能已被别人修改。它们的本地输入与原版本必须始终成对保留。
    const next = { article: written, original: written, coverOriginal: item.coverOriginal }
    setBase(saved)
    setEntries(stageArticle(current, index, next))
    setEntry(next)
    if (written.content !== (article.content ?? item.article.content)) {
      ai.reset()
      remountEditor()
    }
    const articleID = saved.saved_article_id
    if (imageKey !== articleID) {
      setImages(previous => {
        const updated = { ...previous, [articleID]: previous[imageKey] ?? [] }
        delete updated[imageKey]
        return updated
      })
    }
    if (!platformDraft) {
      await navigate(platformDraftEditorPath(path, saved.id), { replace: true, state: { fromSave: true, createdFrom: location.key } })
    }
    if (generate) {
      const result = await submitImage(generate, saved.id, articleID)
      setImages(previous => ({ ...previous, [articleID]: (previous[articleID] ?? []).map(plan => plan.id === result.id ? result : plan) }))
    }
    setNotice('当前篇已保存')
  }

  async function save(generate?: ImagePlan, currentEntry = entry) {
    const mode = targetDraftSave(base?.media_id, base?.articles.length ?? 0, entries.length)
    const current = stageArticle(entries, index, currentEntry)
    const indices = mode === 'update' ? [index] : current.map((_, i) => i)
    if (!platform && !checkRequired(current, indices)) return
    ai.stop()
    setSaving(true)
    setFailure('')
    setNotice('')
    try {
      if (platform) { await savePlatform(current, generate); return }
      for (const i of indices) {
        const candidate = current[i]
        if (!candidate.cover || candidate.uploadedId) continue
        const uploaded = await uploadContentFile(path, candidate.cover, 'image')
        if (!uploaded.media_id) throw new ApiError('微信未返回封面素材 ID，请重新上传。', 502)
        const staged = { ...candidate, uploadedId: uploaded.media_id }
        current[i] = staged
        if (i === index) setEntry(staged)
        else setEntries(previous => stageArticle(previous, i, staged))
        notifyContent(path, 'materials')
      }
      const articles = current.map(item => {
        const article = { ...item.article }
        if (item.uploadedId) article.thumb_media_id = item.uploadedId
        if (article.content_source_url) article.content_source_url = article.content_source_url.trim()
        return article
      })
      let saved: Draft
      if (mode === 'update' && base) {
        saved = await api<Draft>(`${path}/drafts`, { method: 'PATCH', body: {
          media_id: base.media_id, index, article_revision: entry.article.article_revision ?? base.articles[index].article_revision,
          article: editFields(articles[index], base.articles[index]),
        } })
      } else {
        saved = await api<Draft>(`${path}/drafts`, { method: 'POST', body: {
          articles: articles.map((article, i) => editFields(article, base?.articles[i])),
          ...(mode === 'copy' && base ? { source_media_id: base.media_id, source_revision: base.revision } : {}),
        } })
      }
      notifyContent(path, 'wechat-drafts')
      if (saved.card_warning) {
        setCardWarning(`${saved.card_warning} 微信草稿 ID ${saved.media_id}`)
        setRefreshRequired(true)
        if (base && saved.media_id !== base.media_id) setBase({ ...base, media_id: saved.media_id })
        return
      }
      if (saved.media_id !== base?.media_id) {
        await navigate(draftEditorPath(path, saved.media_id), { replace: true, state: { fromSave: true } })
        return
      }
      if (!saved.revision) {
        const written = base!.articles.map((article, i) => i === index ? articles[index] : article)
        const savedEntries = stageArticle(entries, index, { article: written[index] })
        setBase({ ...saved, articles: written })
        setEntries(savedEntries)
        setEntry(savedEntries[index])
        setRefreshRequired(true)
        setNotice('已保存到微信。继续编辑前请重新读取草稿。')
        return
      }
      const list = entriesFrom(saved).map((item, i) => {
        const staged = entries[i]
        return mode === 'update' && i !== index && staged &&
          (staged.cover || Object.keys(editFields(staged.article, base?.articles[i])).length > 0) ? staged : item
      })
      setBase(saved)
      setEntries(list)
      setEntry(list[index])
      if (list[index].article.content !== articles[index].content) {
        ai.reset()
        remountEditor()
      }
      setNotice('已保存到微信')
    } catch (cause) {
      if (generate) changeImage(generate.id, { submitting: false })
      setFailure(errorText(cause))
    } finally { setSaving(false) }
  }

  function startDelivery(action: Delivery) {
    const first = dirty ? unsaved.findIndex(Boolean) : pendingImages.findIndex(Boolean)
    if (first >= 0) {
      go(first)
      setFocusMode(false)
      setFailure(dirty ? `请先保存第 ${first + 1} 篇` : `请先处理第 ${first + 1} 篇的图片`)
      return
    }
    if (!platformDraft || !checkRequired(currentEntries, currentEntries.map((_, i) => i))) return
    setFailure('')
    setPush(action)
  }

  function deliveryDialog(action: Delivery, draft: PlatformDraft) {
    if (!draft.wechat_media_id || dirty || locked || !canManage || !(action === 'preview' ? canPreview : canPublish || canMass)) return null
    const close = () => { setDelivery(undefined); closePush() }
    if (draft.revision !== platformDraft?.revision) {
      return <Modal open centered title="整组版本已变化" footer={null} onCancel={close}>请重新读取平台稿，核对整组内容后再继续。</Modal>
    }
    return <DraftDialog path={path} account={account} access={access} action={action}
      mediaID={draft.wechat_media_id} expected={draft}
      planDate={plan?.date} onPreview={() => setNotice('微信已受理预览请求')}
      onClose={close} showRecords={id => void navigate(contentPagePath(path, 'records') + '?job=' + encodeURIComponent(id))} />
  }

  function closePush() {
    setPush(undefined)
    if (mcp) {
      const params = new URLSearchParams(search)
      params.delete('mcp_push')
      params.delete('mcp_revision')
      setSearch(params, { replace: true })
    }
  }

  async function sendToWechat(revision: string) {
    if (!platformDraft) return
    setPushing(true)
    setNotice('')
    setFailure('')
    try {
      const saved = await api<PlatformDraft>(`${platformDraftPath(path, platformDraft.id)}/push`, {
        method: 'POST', body: { revision, ...(mcp && { mcp_push: mcp.id }) },
      })
      setBase(saved)
      notifyContent(path, 'drafts')
      notifyContent(path, 'wechat-drafts')
      const list = entriesFrom(saved)
      const target = saved.failed_article_id || entry.article.id
      const next = Math.max(0, list.findIndex(item => item.article.id === target))
      setEntries(list)
      switchTo(next, list)
      if (saved.push_error) setFailure(saved.push_error)
      if (saved.wechat_state === 'pushed' && platformDraftState(saved).pushed && saved.wechat_media_id && !saved.locked && !saved.push_error) {
        setNotice('已推送到微信草稿箱')
        if (push && push !== 'push' && saved.revision === revision) setDelivery(push)
      }
    } finally { setPushing(false) }
  }

  function phonePreview(html?: string) {
    const article = html === undefined ? entry.article : { ...entry.article, content: html }
    return <ArticlePreview key={index} showEmpty={!base} article={article} path={path} account={account} />
  }

  function suggestImages(next: ImagePlan[]) {
    if (!next.length) return
    setImages(previous => {
      const current = previous[imageKey] ?? []
      return { ...previous, [imageKey]: [...current, ...next.filter(plan =>
        plan.purpose !== 'cover' || !current.some(existing => existing.purpose === 'cover'))] }
    })
  }

  function applyChatSettings(result: ChatSettingsChange) {
    if (result.cover_prompt && (coverPlan?.submitting || pendingImageJob(coverPlan?.job?.state))) {
      throw new ApiError('封面正在生成，请等待完成后再试。', 409)
    }
    const { patch, reply } = settingsChange(result)
    update(patch)
    // 新篇生图会立即保存，需带上本轮刚写入的设置。
    if (result.cover_prompt) generateCover(result.cover_prompt, { ...entry, article: { ...entry.article, ...patch } })
    return reply
  }

  function generateCover(prompt: string, currentEntry = entry) {
    setImagePurpose(undefined)
    const plan: ImagePlan = { id: coverPlan?.id ?? crypto.randomUUID(), purpose: 'cover', prompt,
      requestID: coverPlan?.prompt.trim() === prompt.trim() ? coverPlan.requestID : undefined }
    if (coverPlan) changeImage(coverPlan.id, { ...plan, job: undefined, error: undefined })
    else suggestImages([plan])
    void generateImage(plan, currentEntry)
  }

  function setCoverAsset(asset: string, coverFetchURL?: string) {
    if (ai.chatting) ai.stop()
    if (coverPlan) changeImage(coverPlan.id)
    setEntry(previous => ({ localID: previous.localID, original: previous.original, coverFetchURL, article: { ...previous.article, cover_asset_id: asset, thumb_media_id: '', thumb_url: '' } }))
    setFieldError(undefined)
    setNotice('')
  }

  function changeImage(id: string, update?: Partial<ImagePlan>) {
    setImages(previous => ({ ...previous, [imageKey]: (previous[imageKey] ?? []).flatMap(plan =>
      plan.id !== id ? [plan] : update ? [{ ...plan, ...update }] : []) }))
  }

  async function submitImage(plan: ImagePlan, draftID: string, articleID: string): Promise<ImagePlan> {
    const requestID = plan.requestID ?? crypto.randomUUID()
    const pendingPlan = { ...plan, requestID, submitting: true, job: undefined, error: undefined }
    // 新建稿和新增文章在保存后才有正式 ID，先按这个 ID 留下可手动重试的请求。
    const key = storagePrefix + draftID
    const stored = readImagePlans(key)
    stored[articleID] = [...(stored[articleID] ?? []).filter(item => item.id !== plan.id), pendingPlan]
    saveImagePlans(key, stored)
    if (articleID === imageKey) changeImage(plan.id, pendingPlan)
    try {
      const job = await startImage(path, workspace.tenant_id, {
        draft_id: draftID, article_id: articleID, purpose: plan.purpose, prompt: plan.prompt.trim(),
      }, requestID)
      return { ...plan, job, requestID: undefined, submitting: false, error: undefined }
    } catch (cause) {
      return { ...plan, job: undefined, submitting: false, requestID, error: errorText(cause) }
    }
  }

  async function generateImage(plan: ImagePlan, currentEntry = entry) {
    setNotice('')
    if (!platformDraft || !entry.article.id) {
      changeImage(plan.id, { submitting: true })
      await save(plan, currentEntry)
      return
    }
    changeImage(plan.id, await submitImage(plan, platformDraft.id, entry.article.id))
  }

  function generateChatImage(plan: ImagePlan) {
    suggestImages([plan])
    void generateImage(plan)
  }

  function quickImage() {
    if (!editor) return
    const { doc, selection } = editor.state
    const index = Math.min(selection.$from.index(0), doc.childCount - 1)
    const context = doc.child(index).textContent || doc.maybeChild(index - 1)?.textContent
    const plan = { ...bodyPlan(doc, index, entry.article.title ?? '', context), reveal: true }
    suggestImages([plan])
  }

  function applyImage(plan: ImagePlan, asset: string, manual: boolean) {
    if (!editor || editor.isDestroyed || !editor.isEditable) return false
    const { doc, selection, schema, tr } = editor.state
    if (doc.content.content.some(node => node.attrs.draftAsset === asset)) return true
    const position = manual ? selection.$from.depth ? selection.$from.after(1) : selection.from : slotPosition(editor.state, plan.id)
    if (position === undefined) return false
    const node = schema.nodes.image.create({ src: draftAssetURL(path, asset), draftAsset: asset, alt: '' })
    editor.view.dispatch(closeHistory(tr).insert(position, node))
    return true
  }

  function adoptGeneratedImage(id: string) {
    if (imagePurpose === 'cover') {
      if (ai.chatting) ai.stop()
      setCoverAsset(id)
    } else if (editor?.isEditable) {
      editor.chain().focus().insertContent({ type: 'image', attrs: { src: draftAssetURL(path, id), draftAsset: id, alt: '' } }).run()
    }
    setImagePurpose(undefined)
  }

  const creatingCopy = !platform && !!base && entries.length > base.articles.length
  const canStage = pending !== undefined && pending !== 'close' && pending !== 'reload' &&
    (!base || entries.length > base.articles.length || pending === 'add')
  const deliveryBlocked = saving || pushing || aiBusy || pushPending || refreshRequired || !canPush
  const canPushRevision = !aiBusy && !hasImageJobs && !!platformDraft && canPush && !dirty && !saving && !pushPending && (!pushed || needsRepush)
  const composing = aiState?.status === 'running' && !!aiState.request.guided
  const layout = aiState?.status === 'done' ? aiState.layout : undefined
  const showChat = canAI && !readOnly && !!editor
  function imageCard(plan: ImagePlan) {
    if (!editor || readOnly) return null
    return <ImageSuggestion key={plan.id} editor={editor} plan={plan} path={path} workspaceID={workspace.tenant_id}
      draftID={platformDraft?.id ?? ''} articleID={entry.article.id ?? ''}
      locked={saving || pushing || refreshRequired || aiBusy || !!aiState?.paragraphs || !!layout}
      onApply={(asset, manual) => {
        if (!applyImage(plan, asset, manual)) return false
        setNotice(['配图已插入', plan.job && imageCost(plan.job), '请保存草稿'].filter(Boolean).join(' · '))
        return true
      }}
      onChange={update => changeImage(plan.id, update)}
      onGenerate={() => void generateImage(plan)}
      onDismiss={() => changeImage(plan.id)} />
  }

  const saveButton = canManage && !locked && <Button type={canPushRevision ? 'default' : 'primary'}
    loading={saving}
    disabled={readOnly || submitting || composing || pushing || refreshRequired || !!base && !creatingCopy && !currentHasChanges}
    onClick={() => void save()}>{platform ? '保存当前篇' : creatingCopy ? '保存为新草稿' : '保存草稿'}</Button>
  const heading = <div className="oa-document-heading">
    <textarea ref={title} className="oa-draft-title" aria-label="标题" placeholder="请输入标题" rows={1} maxLength={32}
      value={entry.article.title ?? ''} readOnly={saving || pushing || readOnly || refreshRequired}
      onKeyDown={event => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          editor?.commands.focus('start')
        }
      }}
      onChange={event => {
        if (ai.chatting || aiState?.request.operation !== 'compose') ai.invalidate()
        update({ title: event.target.value.replace(/\n/g, '') })
      }} />
    {fieldError?.field === 'title' && <p className="oa-inline-error">{fieldError.message}</p>}
    <div className="oa-author-line">
      <Input variant="borderless" prefix={<UserOutlined aria-hidden />} aria-label="作者" placeholder="作者（选填）" maxLength={16}
        value={entry.article.author ?? ''} readOnly={saving || pushing || readOnly || refreshRequired}
        onChange={event => update({ author: event.target.value })} />
      <span>标题 {entry.article.title?.length ?? 0} / 32</span>
    </div>
  </div>
  return <div className="oa-editor" onKeyDownCapture={event => {
    if (event.key === 'Escape' && !event.defaultPrevented && !event.nativeEvent.isComposing &&
      aiBusy &&
      event.target instanceof Element && !event.target.closest('[role="dialog"], [role="alertdialog"], [role="menu"]')) {
      event.preventDefault()
      event.stopPropagation()
      ai.stop()
    }
  }}>
    <header className="oa-editor-header">
      <WeChatAccountHeading account={account} />
      <div className="oa-editor-status" role="status">{saving ? '正在保存…' : pushing ? '正在推送…' :
        unsavedCount ? [notice, `${unsavedCount} 篇未保存`].filter(Boolean).join(' · ') : notice || (dirty ? '有未保存的修改' : base ? platform ? '已保存' : '已保存到微信' : '新建图文')}</div>
      <Space size={8}>
        <Button type="text" aria-pressed={focusMode} disabled={aiBusy || !!aiState?.paragraphs}
          icon={focusMode ? <FullscreenExitOutlined aria-hidden /> : <FullscreenOutlined aria-hidden />}
          onClick={() => setFocusMode(!focusMode)}>{focusMode ? '退出专注' : '专注写作'}</Button>
        {aiState?.external && (aiState.status === 'running' ? <Button size="small" onClick={ai.stop}>停止续写</Button> :
          aiState.message && <span role="status">{aiState.message}</span>)}
        <WorkspaceCredits workspaceId={workspace.tenant_id} name={workspace.name} />
        <Button icon={<EyeOutlined aria-hidden />} onClick={() => setPreview({})}>排版预览</Button>
        {base && (failure || refreshRequired) && <Button disabled={saving} onClick={() => go('reload')}>重新读取</Button>}
        {platform && canManage && !locked && <Button type={canPushRevision ? 'primary' : 'default'}
          icon={<UploadOutlined aria-hidden />} loading={pushing} disabled={!canPushRevision} onClick={() => setPush('push')}>推送到微信</Button>}
        {platformDraft && canManage && !locked && <>
          {canPreview && <Button disabled={deliveryBlocked} onClick={() => startDelivery('preview')}>发到手机</Button>}
          {(canPublish || canMass) && <Button type="primary" disabled={deliveryBlocked || reference.status !== 'success'}
            onClick={() => startDelivery('publish')}>发布与群发</Button>}
        </>}
        <Button type="text" aria-label="关闭编辑页" icon={<CloseOutlined aria-hidden />} onClick={() => go('close')} />
      </Space>
    </header>
    <div className={`oa-editor-columns${focusMode ? ' is-focused' : ''}${showChat ? '' : ' no-chat'}`}>
      <aside className="oa-editor-sidebar">
        <section className="oa-editor-group">
          <div className="oa-group-heading">
            <h2>本组文章 <span>{entries.length} / 8</span></h2>
          </div>
          <div className="oa-editor-articles">{currentEntries.map((item, i) =>
            <div className="oa-editor-row" key={platform ? entryKey(item) : i}>
              <EditorCard path={path} entry={item} unsaved={unsaved[i]} pending={pendingImages[i]} index={i} active={i === index} onClick={() => go(i)} />
              {canManage && !locked && entries.length > 1 && (platform || i >= (base?.articles.length ?? 0)) &&
                <Button type="text" size="small" disabled={saving || pushing || submitting || !!(platformDraft && item.article.id && platformDraft.articles.length === 1)} icon={<CloseOutlined aria-hidden />}
                  aria-label={`移除第 ${i + 1} 篇`} title={platform ? '移除文章' : '移除未保存的文章'} onClick={() => requestRemove(i)} />}
            </div>)}</div>
          {canManage && !locked && <Button block type="dashed" icon={<PlusOutlined aria-hidden />}
            disabled={readOnly || saving || pushing || entries.length >= 8} onClick={() => go('add')}>新增文章</Button>}
          {creatingCopy && <p className="oa-copy-hint subtle">保存后将生成一组新草稿，原草稿仍可查看。</p>}
        </section>
        {platform && <div className="oa-draft-sync">
          {reference.status === 'error' && <RequestError error={reference.error} retry={retryReference} />}
          {topic && <details className="oa-editor-topic" open>
            <summary>选题资料 · {topic.title}</summary>
            {topic.notes && <p>{topic.notes}</p>}
            {topic.links?.map((link, i) => <div key={i}><ExternalLink url={link}>{link}</ExternalLink></div>)}
          </details>}
          {plan?.date && <span>计划日 {plan.date}</span>}
          <h2><WechatOutlined aria-hidden />微信草稿箱 <span>{pushed && !dirty ? '已推送' : '未推送'}</span></h2>
          {platformDraft?.wechat_media_id && <Link to={contentPagePath(path, 'wechat-drafts')} target="_blank" rel="noopener">查看微信草稿</Link>}
          {platformDraft?.last_pushed_at && <span>最近推送 <span>{dateText(platformDraft.last_pushed_at)}</span></span>}
          {wechatState && <span>微信端 <WechatDraftStatus state={wechatState} history={!pushed} /></span>}
          {!canPush && canManage && !locked && <p className="subtle">微信草稿权限就绪后即可推送。</p>}
          {platformDraft?.publish_job_id && <Link to={`${contentPagePath(path, 'records')}?job=${encodeURIComponent(platformDraft.publish_job_id)}`}>查看发布记录</Link>}
          <ExternalLink url={entry.article.article_url}>打开微信文章</ExternalLink>
          {canManage && platformDraft && <Button size="small" onClick={() => setCopy(true)}>复制为新草稿</Button>}
          {canPush && canManage && needsPushReview && <Button size="small" onClick={() => { setResolvedMediaID(''); setResolve(true) }}>核对推送</Button>}
          {platformDraft && (platformDraft.wechat_media_id || ['pushing', 'publishing', 'publish_unknown', 'pending', 'unknown'].includes(wechatState ?? '')) &&
            <Button size="small" disabled={saving || pushing} onClick={() => go('reload')}>刷新状态</Button>}
        </div>}
      </aside>
      {showChat && editor && <AiWriting tid={workspace.tenant_id} article={imageKey} path={path} onChatImage={generateChatImage} key={path + generation} editor={editor} ai={ai} locked={aiLocked} platform={platform}
        title={entry.article.title ?? ''} onSettings={applyChatSettings}
        cover={entry.cover || entry.article.cover_asset_id || entry.article.thumb_media_id || coverURL}
        settings={{ digest: entry.article.digest, content_source_url: entry.article.content_source_url, comments: commentSetting(entry.article), has_cover: !!coverURL }}
        caretPopupVisible={caretPopupVisible}
        locateTitle={(from, to) => { title.current?.focus(); title.current?.setSelectionRange(from, to) }}
        onCompose={(request, images, onQuestion, project) => {
          composeSeed.current = { title: entry.article.title, digest: entry.article.digest }
          return ai.start({ ...request, title: entry.article.title }, aiTarget(editor.state), {
            images, onQuestion, makeCover: !coverURL,
            onCover: file => setEntry(previous => previous.cover || previous.article.cover_asset_id || previous.article.thumb_media_id
              ? previous : { ...previous, cover: file }),
          }, false, project)
        }} />}
      <main className="oa-editor-body">
        <div className="oa-editor-paper">
          {cardWarning && <Alert className="oa-editor-alert" type="warning" showIcon title={cardWarning} />}
          {(failure || platformDraft?.push_error) && <Alert className="oa-editor-alert" type="error" showIcon title={failure || platformDraft?.push_error} />}
          <RichText key={generation} heading={heading} path={path} workspaceID={workspace.tenant_id} platform={platform} html={entry.article.content} focused={body} disabled={unsupportedArticle}
            locked={saving || pushing || readOnly || refreshRequired}
            onEditor={setEditor} rewriteTarget={ai.rewriteTarget} onGenerateImage={canGenerateImage ? () => setImagePurpose('body') : undefined}
            onQuickImage={platform && !readOnly && !saving && !pushing && !refreshRequired && !aiBusy ? quickImage : undefined}
            onContinue={aiLocked || aiBusy ? undefined : () => setContinuePrompt('')}
            onChange={value => { if (!saving && !pushing && !readOnly && !refreshRequired) update({ content: value }) }} />
          {plans.filter(plan => plan.purpose === 'body').map(imageCard)}
          {fieldError?.field === 'body' && <p className="oa-inline-error">{fieldError.message}</p>}
        </div>
        <section className="oa-editor-settings" aria-label="发布设置">
          <fieldset disabled={saving || pushing || readOnly || refreshRequired}>
            <div className="oa-settings-cover">
              <CoverPicker key={generation} path={path} cover={coverURL} focused={coverField} disabled={saving || pushing || readOnly || refreshRequired}
                canSelect={canPush} onGenerate={platform ? () => {
                  if (ai.chatting) ai.stop()
                  setImagePurpose('cover')
                } : undefined}
                fetchURL={entry.coverFetchURL ?? platformDraft?.cover_fetch_urls?.[entry.article.cover_asset_id ?? '']}
                plan={coverPlan} original={entry.coverOriginal ?? entry.cover ?? entry.article.cover_asset_id}
                onDismiss={() => { if (coverPlan) changeImage(coverPlan.id) }}
                onCrop={(file, coverOriginal) => {
                  if (ai.chatting) ai.stop()
                  if (coverPlan) changeImage(coverPlan.id)
                  setNotice('')
                  setEntry(previous => ({
                    localID: previous.localID, original: previous.original,
                    article: { ...previous.article, thumb_media_id: '', thumb_url: '', ...(platform ? { cover_asset_id: '' } : {}) },
                    cover: file, coverOriginal,
                  }))
                  setFieldError(undefined)
                }}
                onSelect={item => {
                  if (ai.chatting) ai.stop()
                  if (coverPlan) changeImage(coverPlan.id)
                  setNotice('')
                  setEntry(previous => ({ localID: previous.localID, original: previous.original, article: { ...previous.article, thumb_media_id: item.media_id, thumb_url: '', ...(platform ? { cover_asset_id: '' } : {}) } }))
                  setFieldError(undefined)
                }} />
              {fieldError?.field === 'cover' && <p className="oa-inline-error">{fieldError.message}</p>}
            </div>
            <label className="oa-setting"><span>摘要</span>
              <Input.TextArea aria-label="摘要" placeholder="填写摘要（选填）" value={entry.article.digest ?? ''} rows={2} maxLength={128}
                onChange={event => update({ digest: event.target.value })} /><small>{entry.article.digest?.length ?? 0}/128</small></label>
            <label className="oa-setting"><span>原文</span><Input.TextArea aria-label="阅读原文链接" placeholder="添加原文链接（选填）" ref={source} rows={1} autoSize={{ minRows: 1, maxRows: 3 }} maxLength={1024} value={entry.article.content_source_url ?? ''}
              status={fieldError?.field === 'source' ? 'error' : undefined} onChange={event => update({ content_source_url: event.target.value })} />
              {fieldError?.field === 'source' && <p className="oa-inline-error">{fieldError.message}</p>}</label>
            <div className="oa-setting"><h3 id="oa-comment-label">留言</h3>
              <Radio.Group optionType="button" size="small" aria-labelledby="oa-comment-label" value={commentSetting(entry.article)} onChange={event => {
                const value = event.target.value as CommentSetting
                update(commentFields(value))
              }}>
                <Radio.Button value="off">关闭</Radio.Button>
                <Radio.Button value="all">所有人</Radio.Button>
                <Radio.Button value="fans">仅粉丝</Radio.Button>
              </Radio.Group>
            </div>
          </fieldset>
          {saveButton}
          <ExternalLink url={entry.article.url}>打开微信临时预览</ExternalLink>
        </section>
      </main>
      <aside className="oa-editor-preview">
        <div className="oa-preview-heading"><h2><MobileOutlined aria-hidden /> 实时预览</h2>
          {!layout && <Button type="text" size="small" icon={<FullscreenOutlined aria-hidden />} onClick={() => setPreview({})}>放大</Button>}
        </div>
        {layout ? <AiComparison draft={layout.draft} preview={phonePreview} enlarge={html => setPreview({ html })}
          apply={ai.applyLayout} cancel={ai.dismiss} locked={aiLocked} /> : <div className="oa-preview-screen">{phonePreview()}</div>}
        <RewriteModal ai={ai} locked={aiLocked} />
      </aside>
    </div>
    {caretTarget && aiState && <AiPopup anchor={thinkingAnchor} label="AI 编辑进度" thinking onVisibilityChange={setCaretPopupVisible}>
      <AiThinking line={aiState.thinking} label={aiStageLabel.continue} credit={aiState.credit} stop={ai.stop} />
    </AiPopup>}
    {continuePrompt !== undefined && editor && <Modal open centered title="AI 续写" okText="开始续写" cancelText="取消"
      onCancel={() => setContinuePrompt(undefined)} onOk={() => {
        const { doc, selection } = editor.state
        const target = continuationTarget(doc, Math.min(selection.$to.index(0), doc.childCount - 1))
        setContinuePrompt(undefined)
        void ai.start({ operation: 'continue', title: entry.article.title, instruction: continuePrompt.trim(),
          context_heading: target.heading, blocks: target.blocks }, target, undefined, true)
      }}>
      <Input.TextArea autoFocus aria-label="续写要求" rows={3} placeholder="写下续写要求，留空则沿用上文的语气"
        value={continuePrompt} onChange={e => setContinuePrompt(e.target.value)} />
    </Modal>}
    {preview && <Modal open centered className="oa-expanded-preview" title="排版预览" width={466} onCancel={() => setPreview(undefined)} footer={<Button onClick={() => setPreview(undefined)}>关闭</Button>}>
      {phonePreview(preview.html)}
    </Modal>}
    {imagePurpose && <ImageGeneration path={path} draftID={platformDraft?.id}
      articleID={entry.article.id} purpose={imagePurpose}
      hint={coverPlan?.prompt || entry.article.title || entry.article.image_hint}
      onAdopt={adoptGeneratedImage} onGenerate={generateCover}
      onClose={() => setImagePurpose(undefined)} />}
    {dirty && <DraftLeaveGuard closing={closing} />}
    {pending !== undefined && <Modal open centered title="还有内容未保存" onCancel={() => setPending(undefined)} footer={[
      <Button key="continue" onClick={() => setPending(undefined)}>继续编辑</Button>,
      ...(canStage ? [<Button key="stage" onClick={() => proceed(pending, true)}>暂存本篇并切换</Button>] : []),
      <Button key="discard" danger type="primary" onClick={() => proceed(pending)}>{pending === 'close' ? '放弃修改并关闭' : pending === 'reload' ? '放弃修改并重新读取' : '放弃修改并切换'}</Button>,
    ]}><p>{pending === 'close' || pending === 'reload' ? '离开当前编辑状态后，未保存的输入将丢失。' : '切换后，这篇文章将恢复到上一次保存或暂存的内容。'}</p></Modal>}
    {removeIndex !== undefined && <ConfirmAction title="移除文章" okText="移除文章" danger onClose={() => setRemoveIndex(undefined)}
      run={() => removeArticle(removeIndex)}>
      <p>第 {removeIndex + 1} 篇「{currentEntries[removeIndex].article.title || '未命名文章'}」
        {platform && entries[removeIndex].article.id ? '将立即从平台草稿移除，本篇未保存的修改也会丢失。' : '的本地内容将丢失。'}</p>
    </ConfirmAction>}
    {platformDraft && copy && <CopyDraftDialog path={path} id={platformDraft.id} onClose={() => setCopy(false)} />}
    {platformDraft && delivery && deliveryDialog(delivery, platformDraft)}
    {platformDraft && (push || mcp) && <DraftPushDialog path={path} id={platformDraft.id} account={account} mcp={mcp}
      renderSynced={push && push !== 'push' && !mcp ? draft => deliveryDialog(push, draft) : undefined}
      disabled={!canPush || !canManage || saving || dirty || hasImageJobs || aiBusy}
      pushing={pushing} onClose={closePush} onConfirm={sendToWechat} />}
    {platformDraft && resolve && <ConfirmAction title="核对微信草稿" okText={resolvedMediaID.trim() ? '关联草稿' : '解除待核对'}
      danger={!resolvedMediaID.trim()} onClose={() => setResolve(false)} run={async () => {
        const id = resolvedMediaID.trim()
        const saved = await api<PlatformDraft>(`${platformDraftPath(path, platformDraft.id)}/push/resolve`,
          { method: 'POST', body: id ? { media_id: id } : {} })
        setBase(saved)
        notifyContent(path, 'drafts')
        notifyContent(path, 'wechat-drafts')
      }}>
      <p>请先核对微信草稿箱。找到本次推送的草稿时填写素材 ID，确认没有对应草稿时可解除待核对。</p>
      <label className="oa-setting">微信草稿素材 ID<Input value={resolvedMediaID} onChange={event => setResolvedMediaID(event.target.value)} /></label>
    </ConfirmAction>}
  </div>
}

function EditorCard({ path, entry, index, active, onClick, unsaved, pending }: {
  path: ApiPath; entry: DraftEntry; index: number; active: boolean; onClick: () => void; unsaved: boolean; pending?: boolean
}) {
  const cover = useObjectURL(entry.cover)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (active) button.current?.scrollIntoView({ block: 'nearest' })
  }, [active])
  return <button ref={button} className="oa-article-select" aria-pressed={active} type="button" onClick={onClick}>
    <ArticleCard path={path} article={entry.article} cover={cover} index={index} />
    {(unsaved || pending) && <small className="oa-article-state">{[unsaved && '未保存', pending && '图片待处理'].filter(Boolean).join(' · ')}</small>}
  </button>
}
