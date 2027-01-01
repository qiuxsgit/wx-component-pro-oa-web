import { BgColorsOutlined, BoldOutlined, CheckOutlined, DownOutlined, FontColorsOutlined, ItalicOutlined, RollbackOutlined, UnderlineOutlined } from '@ant-design/icons'
import ColorPicker, { Color } from '@rc-component/color-picker'
import '@rc-component/color-picker/assets/index.css'
import type { Editor } from '@tiptap/react'
import { Button } from 'antd'
import { useId, useState, type ReactNode } from 'react'
import { applyFormat, captureFormat, recentColors, rememberColor, type FontStyle } from './editorFormatting'
import { ToolPopup } from './TableTools'
import { selectedCells, updateCells } from './articleTable'

const shades = [
  'ffffff f5f5f5 e8e8e8 d9d9d9 bfbfbf 8c8c8c 595959 262626',
  'ffebe9 fff0e1 fff8cf edf8db edf4f2 e8f3ff f1ebff fdeaf4',
  'ffd2ce ffdfb4 ffe99c cfeeb6 b8eae1 cce4ff ded4ff facfe6',
  'fba8a2 ffc078 ffda66 9bda78 72d9ca 93c5ff bca6fa f499c9',
  'e64b45 ed7917 eeb21b 58ad49 15aa9a 3979e8 8761de d95699',
  'a62a2a 9e4b12 916600 2c6a30 17675f 234e9f 543491 90275e',
].join(' ').split(' ').map(hex => '#' + hex)

type PaletteProps = {
  current?: string | null; onApply: (color: string) => void
  pickerID?: string; ink?: boolean; onPreview?: (color: string) => void
}

export function Palette({ current, onApply, ink, onPreview, pickerID }: PaletteProps) {
  const [recent] = useState(recentColors)
  const start = current ? new Color(current).toHexString() : ''
  const [value, setValue] = useState(start)
  const [custom, setCustom] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const [changed, setChanged] = useState(false)
  const color = value || (ink ? '#202533' : '#ffffff')
  function preview(next: string) {
    setInvalid(false)
    setChanged(true)
    setValue(next)
    onPreview?.(next)
  }
  function apply(next: string) {
    if (!/^#[a-f0-9]{6}$/i.test(next)) { setInvalid(true); return }
    onApply(next)
    if (!ink || changed) rememberColor(next)
  }
  function grid(colors: string[], label: string) {
    return <div className="oa-color-grid" role="group" aria-label={label}>{colors.map(c =>
      <button type="button" key={c} title={c} aria-label={c} aria-pressed={c === value}
        style={{ background: c, color: new Color(c).isDark() ? 'white' : '#263145' }}
        onMouseDown={e => e.preventDefault()} onClick={() => ink ? preview(c) : apply(c)}>
        {c === value && <CheckOutlined />}</button>)}</div>
  }
  return <div className="oa-color-panel">
    <div className="oa-recent">最近使用{!recent.length && <span>暂无</span>}</div>
    {recent.length > 0 && grid(recent, '最近使用')}
    <hr />
    {custom ? <ColorPicker disabledAlpha value={color} onChange={c => preview(c.toHexString())} />
      : <>{grid(shades.slice(0, 8), '灰阶')}{grid(shades.slice(8), '预设颜色')}</>}
    <hr />
    <div className="oa-color-hex">
      <button type="button" id={pickerID} aria-label="自定义颜色" title="自定义颜色" aria-pressed={custom} onClick={() => setCustom(!custom)}>
        <span style={{ background: color }} /></button>
      <input aria-label="十六进制颜色" maxLength={7} value={color.toUpperCase()} onFocus={e => e.target.select()}
        onChange={e => preview('#' + e.target.value.replace(/^#/, '').toLowerCase())}
        onKeyDown={e => { if (e.key === 'Enter') apply(color) }} />
      <Button size="small" type="primary" onClick={() => apply(color)}>应用</Button>
    </div>
    {invalid && <div role="alert" className="oa-color-error">请输入 6 位十六进制色值</div>}
  </div>
}

export function FillButton({ label, current, disabled, onApply }: {
  label: string; current?: string | null; disabled?: boolean; onApply: (color: string | null) => void
}) {
  return <ToolPopup label={label} disabled={disabled}
    icon={<><span className="oa-fill"><BgColorsOutlined /><i style={{ background: current || 'white' }} /></span><DownOutlined /></>}>
    {close => <><div className="oa-panel-title"><strong>{label}</strong>
      <Button type="text" size="small" onClick={() => { onApply(null); close() }}>无底色</Button></div>
      <Palette current={current} onApply={color => { onApply(color); close() }} /></>}
  </ToolPopup>
}

const families = [['', '默认字体'], ['sans-serif', '无衬线体'], ['serif', '衬线体'], ['KaiTi', '楷体'], ['monospace', '等宽体']]
const styles = [['bold', '粗体', <BoldOutlined />], ['italic', '斜体', <ItalicOutlined />], ['underline', '下划线', <UnderlineOutlined />]] as const

function FontPanel({ editor, cells, close }: { editor: Editor; cells: boolean; close: () => void }) {
  const source = captureFormat(editor.state, cells)?.font ?? {}
  const [patch, set] = useState<FontStyle>({})
  const font = { ...source, ...patch }
  const pickerID = useId()
  function commit(next: FontStyle) {
    applyFormat(editor, { font: next }, cells)
    close()
  }
  return <>
    <div className="oa-panel-title"><strong>{cells ? '单元格字体' : '文字样式'}</strong>
      <Button type="text" icon={<RollbackOutlined />} size="small" onClick={() => commit({
        fontFamily: null, fontSize: null, color: null, bold: false, italic: false, underline: false,
      })}>恢复默认</Button></div>
    <div className="oa-font-options">
      <select aria-label="字体" value={font.fontFamily ?? ''} onChange={e => set({ ...patch, fontFamily: e.target.value || null })}>
        {families.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
      <select aria-label="字号" value={font.fontSize || ''} onChange={e => set({ ...patch, fontSize: e.target.value || null })}>
        <option value="">默认字号</option>{[12,13,14,15,16,17,18,20,22,24,28,32].map(n => <option key={n} value={n+'px'}>{n} px</option>)}</select>
    </div>
    <div className="oa-font-options">
      {styles.map(([name,label,icon]) => <Button size="small" type="text" key={name} aria-label={label} aria-pressed={!!font[name]} icon={icon}
        onClick={() => set({ ...patch, [name]: !font[name] })} />)}
      <label htmlFor={pickerID} title="自定义字色">字色 <i className="oa-color-swatch" style={{ background: font.color || '#202533' }} /></label>
    </div>
    <Palette ink pickerID={pickerID} current={source.color} onPreview={color => set({ ...patch, color })}
      onApply={color => commit(patch.color ? { ...patch, color } : patch)} />
  </>
}

export function FontButton({ editor, cells = false, disabled }: { editor: Editor; cells?: boolean; disabled?: boolean }) {
  return <ToolPopup label={cells ? '单元格字体' : '字体与字色'} icon={<FontColorsOutlined />} disabled={disabled}>
    {close => <FontPanel editor={editor} cells={cells} close={close} />}</ToolPopup>
}

const horizontal = ['left','center','right']
const vertical = ['top','middle','bottom']
function alignIcon(x: number, y: number): ReactNode {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
    <rect x="1.7" y="1.7" width="20.6" height="20.6" rx="2" opacity=".6" />
    <path d={'M' + (4 + x * 3) + ' ' + (5 + y * 4) + 'h10m-10 3h10m-10 3h10'} /></svg>
}

export function CellAppearance({ editor, disabled }: { editor: Editor; disabled?: boolean }) {
  const cells = selectedCells(editor.state)
  const attrs = cells[0]?.node.attrs ?? {}
  const x = horizontal.indexOf(attrs.align || 'left'), y = vertical.indexOf(attrs.verticalAlign || 'middle')
  return <>
    <FillButton label="单元格底色" current={cells.every(c => c.node.attrs.background === attrs.background) ? attrs.background : null}
      disabled={disabled} onApply={background => updateCells(editor, { background })} />
    <ToolPopup label="单元格对齐方式" disabled={disabled} icon={<>{alignIcon(x, y)}<DownOutlined /></>}>
      {close => <div className="oa-align-grid">
        {vertical.map((verticalAlign, j) => horizontal.map((align, i) => {
          const label = ['顶部','垂直居中','底部'][j] + ' · ' + ['左对齐','水平居中','右对齐'][i]
          return <button type="button" key={label} title={label} aria-label={label} aria-pressed={x === i && y === j}
            onClick={() => { updateCells(editor, { align, verticalAlign }); close() }}>{alignIcon(i,j)}</button>
        }))}
      </div>}
    </ToolPopup>
  </>
}
