import { useId, useLayoutEffect, useRef, useState } from 'react'
import { display, sources, type Day, type Measurement } from '../lib/analytics'

export function Graph({
  values,
  dates,
  previous = [],
  title,
}: {
  values: Measurement[]
  dates: string[]
  previous?: Measurement[]
  title: string
}) {
  const ref = useRef<SVGSVGElement>(null)
  const gradient = useId()
  const [hover, setHover] = useState(-1)
  const [{ width, height }, resize] = useState({ width: 660, height: 198 })
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  const n = values.length
  const peak = Math.max(...[...values, ...previous].map((v) => v ?? 0), 1)
  const power = 10 ** Math.max(0, Math.floor(Math.log10(peak)) - 1)
  const step = Math.ceil(peak / 4 / power) * power
  const left = 64,
    right = width - 24,
    bottom = height - 32,
    plot = right - left
  const x = (i: number) => left + (n === 1 ? 0.5 : i / (n - 1)) * plot
  const y = (v: number) => bottom - (v / (step * 4)) * (bottom - 18)
  const ticks = Math.max(1, Math.min(n - 1, Math.floor(plot / 64)))
  const tickSet = new Set(Array.from({ length: ticks + 1 }, (_, i) => Math.round((i * (n - 1)) / ticks)))
  const selected = hover >= 0 && hover < n
  function line(points: Measurement[], prior = false) {
    const color = prior ? '#9cabbf' : 'var(--focus)'
    const path = points.map((v, i) => (v == null ? '' : (points[i - 1] == null ? 'M' : 'L') + x(i) + ' ' + y(v))).join(' ')
    return (
      <>
        {!prior && n > 1 && points.every((v) => v != null) && (
          <path d={path + ' L' + right + ' ' + bottom + ' L' + left + ' ' + bottom + 'Z'} fill={`url(#${gradient})`} />
        )}
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth={prior ? 1.7 : 2.6}
          strokeDasharray={prior ? '5 5' : undefined}
          strokeLinejoin="round"
        />
        {points.map(
          (v, i) =>
            v != null &&
            (i === hover || (!prior && n < 11) || (points[i - 1] == null && points[i + 1] == null)) && (
              <circle key={i} cx={x(i)} cy={y(v)} r={i === hover ? 5 : 3.4} fill="white" stroke={color} strokeWidth="2.2" />
            ),
        )}
      </>
    )
  }
  return (
    <div className="graph" onMouseLeave={() => setHover(-1)}>
      <svg
        role="img"
        aria-label={title + '趋势'}
        ref={ref}
        onMouseMove={(e) => {
          const offset = e.clientX - e.currentTarget.getBoundingClientRect().left - left
          setHover(Math.min(n - 1, Math.max(0, Math.round((offset / plot) * (n - 1)))))
        }}
      >
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#446bf4" stopOpacity=".18" />
            <stop offset="1" stopColor="#446bf4" stopOpacity=".005" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <line x1={left} x2={right} y1={y(i * step)} y2={y(i * step)} stroke="#e9ecf3" strokeDasharray={i ? '3 3' : undefined} />
            <text x={left - 9} y={y(i * step) + 4} textAnchor="end">
              {display(i * step)}
            </text>
          </g>
        ))}
        {line(previous, true)}
        {line(values)}
        {dates.map(
          (d, i) =>
            tickSet.has(i) && (
              <text key={d} x={x(i)} y={height - 10} textAnchor="middle">
                {d.slice(5).replace('-', '/')}
              </text>
            ),
        )}
        {selected && <line x1={x(hover)} x2={x(hover)} y1={18} y2={bottom} stroke="#6786f7" strokeDasharray="3 3" />}
      </svg>
      {selected && (
        <div className="tip" style={{ left: Math.min(width - 155, Math.max(0, x(hover) - 68)) }}>
          {dates[hover]} · {title}
          <br />
          <b>{display(values[hover], title.endsWith('人数') ? ' 人' : title.slice(-2, -1))}</b>
          {!!previous.length && <div>上期 {display(previous[hover])}</div>}
        </div>
      )}
    </div>
  )
}

export function Sources({ days }: { days: (Day | undefined)[] }) {
  const data = sources(days)
  const peak = Math.max(data[0]?.value ?? 0, 1)
  return (
    <div className="sources">
      {data.length ? (
        data.map(({ name, value }, i) => (
          <div key={name}>
            <span>{name}</span>
            <section>
              <i style={{ width: ((value ?? 0) / peak) * 100 + '%', background: i ? '#88a7fa' : 'var(--focus)' }} />
            </section>
            <b>{display(value)}</b>
          </div>
        ))
      ) : (
        <span className="subtle">微信暂未返回阅读来源</span>
      )}
    </div>
  )
}
