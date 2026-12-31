import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react'

const PREFERRED_ADDON_NAME = 'Anime Kitsu'
const BLOCKED_STREAM_HOSTS = ['yourupload', 'your upload', 'uqload']

const DEFAULT_ADDON_URLS: string[] = [
  'https://anime-kitsu.strem.fun/manifest.json',
  'https://pigamer37.alwaysdata.net/manifest.json',
]

const paths: Record<string, ReactNode> = {
  flame: <path d="M12 22c-4.4 0-7-2.9-7-6.5 0-2.9 1.5-5 3.3-6.6-.1 2 1.1 3 1.1 3C12 8.7 12.9 5 12 2c3.7 2.9 5.2 6.1 5.2 9.1.8-.5 1.3-1.3 1.5-2.3 1.4 1.8 2.3 4 2.3 6.5 0 4.2-3.1 6.7-7.1 6.7 1.5-.9 2.3-2.1 2.3-3.7 0-2-1.5-3.4-3.1-4.9.1 1.7-.8 3-1.8 4.3-1.2 1.6-.7 3.3.7 4.3Z" fill="currentColor" stroke="none" />,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
  play: <path d="m8 5 12 7-12 7Z" fill="currentColor" stroke="none" />,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m5 12 4 4L19 6" />,
  left: <path d="m15 18-6-6 6-6" />,
  right: <path d="m9 18 6-6-6-6" />,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  star: <path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z" fill="currentColor" stroke="none" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  bookmark: <path d="M6 4h12v16l-6-4-6 4Z" />,
  addon: <path d="M20 9h-3V6a2 2 0 0 0-4 0v3H9V6a2 2 0 0 0-4 0v3H3v4h3a2 2 0 0 1 0 4H3v4h6v-3a2 2 0 0 1 4 0v3h7v-4h-3a2 2 0 0 1 0-4h3Z" />,
  external: <><path d="M14 4h6v6" /><path d="M10 14 20 4" /><path d="M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5" /></>,
  copy: <><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
}

const STORAGE_KEYS = {
  addons: 'wazaanimes.addons.v1',
  savedStremio: 'wazaanimes.savedStremio.v1',
  history: 'wazaanimes.history.v1',
  progress: 'wazaanimes.progress.v1',
  proxy: 'wazaanimes.proxy.v1',
  dismissedDefaults: 'wazaanimes.dismissedDefaults.v1',
}

type WatchProgress = {
  episodeIndex: number
  episodeId: string
  episodeLabel: string
  currentTime: number
  duration: number
  sourceId?: string
  updatedAt: number
}

const DEFAULT_LOCAL_PROXY = '/api/proxy?url='
const translationCache = new Map<string, string>()

async function translateToEs(text: string, signal?: AbortSignal): Promise<string> {
  const clean = text.trim()
  if (!clean) return ''
  const cached = translationCache.get(clean)
  if (cached) return cached
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=${encodeURIComponent(clean)}`
    const res = await fetch(url, { signal })
    if (!res.ok) return clean
    const data = (await res.json()) as [[string, string][]]
    const translated = data[0].map((part) => part[0]).join('')
    translationCache.set(clean, translated)
    return translated
  } catch {
    return clean
  }
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage errors.
  }
}

function formatTime(sec: number) {
  if (!Number.isFinite(sec) || sec <= 0) return ''
  const total = Math.floor(sec)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

function Art({ src, className = '', color }: { src: string; className?: string; color: string }) {
  const [failed, setFailed] = useState(!src)
  useEffect(() => { setFailed(!src) }, [src])
  return failed
    ? <div role="img" aria-label="Ilustración no disponible" className={`grid place-items-center text-white ${className}`} style={{ background: `radial-gradient(ellipse at 60% 25%, ${color}, #17191e)` }}><Icon name="flame" size={36} /></div>
    : <img alt="" src={src} className={className} onError={() => setFailed(true)} />
}

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function SectionTitle({ icon, children }: { icon: string; children: ReactNode }) {
  return <h2 className="flex items-center gap-3 font-display text-[32px] leading-none font-bold tracking-wide uppercase sm:text-[34px]">
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#ff642c]/12 text-accent"><Icon name={icon} size={20} /></span>
    {children}
  </h2>
}

function StremioPosterCard({
  item,
  open,
  saved,
  progress,
  showEpisodeBadge = false,
}: {
  item: StremioMetaPreview
  open: () => void
  saved: boolean
  progress?: WatchProgress
  showEpisodeBadge?: boolean
}) {
  const pct = progress && progress.duration > 0
    ? Math.min(100, Math.max(0, Math.round((progress.currentTime / progress.duration) * 100)))
    : 0
  const timeText = progress ? formatTime(progress.currentTime) : ''
  const epLabel = progress?.episodeLabel || (showEpisodeBadge ? 'Ep. 1' : '')

  return <button type="button" onClick={open} className="group min-w-0 rounded-xl text-left">
    <div className="relative isolate aspect-[.736] overflow-hidden rounded-xl border border-line bg-panel transition group-hover:border-accent/70">
      <Art src={item.poster ?? ''} color="#262936" className="size-full object-cover transition duration-300 group-hover:scale-105" />
      <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/75 via-transparent to-black/20" />
      <span className="absolute top-2.5 left-2.5 max-w-[82%] truncate rounded bg-[#0b0c10]/90 px-2 py-1 text-[11px] font-bold tracking-wide text-accent">{item.addonName}</span>
      {item.imdbRating && <span className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded bg-[#0b0c10]/90 px-2 py-1 text-xs font-bold"><span className="text-[#ffc16a]"><Icon name="star" size={13} /></span>{item.imdbRating}</span>}
      {saved && <span aria-label="Guardado" className="absolute bottom-3 left-2.5 rounded bg-accent p-1.5 text-[#160a05]"><Icon name="bookmark" size={15} /></span>}
      {epLabel && (
        <span className="absolute right-2.5 bottom-3 rounded bg-[#0b0c10]/95 px-2 py-0.5 text-[11px] font-bold text-accent">
          {epLabel}{timeText ? ` · ${timeText}` : ''}
        </span>
      )}
      {pct > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/15">
          <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
    <h3 className="mt-2.5 line-clamp-2 text-base leading-snug font-bold">{item.name}</h3>
    <p className="mt-1 truncate text-sm text-muted">
      {epLabel
        ? `${epLabel}${timeText ? ` · ${timeText}` : ''}`
        : item.genres?.length
          ? item.genres.slice(0, 2).join(' · ')
          : item.releaseInfo || item.type}
    </p>
  </button>
}

type View = 'Inicio' | 'Explorar' | 'Mi lista'
type MediaSource = { url: string; kind: 'hls' | 'video' | 'embed' }
type ExternalKind = MediaSource['kind'] | 'vtt'
type CatalogSource = MediaSource & { anime: string; episode?: number; label: string }

type StremioExtra = { name: string; isRequired?: boolean; options?: string[] }
type StremioCatalog = { type: string; id: string; name?: string; extra?: StremioExtra[] }
type StremioResource = string | { name: string; types?: string[]; idPrefixes?: string[] }
type StremioManifest = {
  id: string
  name: string
  version?: string
  description?: string
  logo?: string
  types?: string[]
  catalogs?: StremioCatalog[]
  resources?: StremioResource[]
  idPrefixes?: string[]
  behaviorHints?: { configurable?: boolean; configurationRequired?: boolean }
}

type StremioMetaPreview = {
  id: string
  type: string
  name: string
  poster?: string
  background?: string
  description?: string
  genres?: string[]
  releaseInfo?: string
  imdbRating?: string
  addonUrl: string
  addonName: string
}

type StremioVideo = {
  id: string
  title?: string
  name?: string
  season?: number
  episode?: number
  number?: number
  released?: string
  thumbnail?: string
  overview?: string
}

type StremioSubtitle = { id?: string; url: string; lang?: string }
type StremioStream = {
  url?: string
  name?: string
  title?: string
  description?: string
  externalUrl?: string
  infoHash?: string
  subtitles?: StremioSubtitle[]
  behaviorHints?: { proxyHeaders?: unknown; notWebReady?: boolean }
}

type LocalAddon = { format: 'aniverse'; name: string; url: string; enabled: boolean; sources: CatalogSource[] }
type StremioAddon = {
  format: 'stremio'
  name: string
  url: string
  configureUrl?: string
  enabled: boolean
  manifest: StremioManifest
  lastError?: string
}
type Addon = LocalAddon | StremioAddon

type Details = { kind: 'stremio'; item: StremioMetaPreview; initialChapter?: number }

type PlayableStreamOption = {
  id: string
  label: string
  rawLabel: string
  source: MediaSource
  subtitle?: string
  hasProxyHeaders?: boolean
}

const playerField = 'min-h-11 w-full min-w-0 rounded-lg border border-line bg-canvas px-3 text-sm text-ink disabled:text-muted'

function httpOrHttpsUrl(input: string, base?: string, allowHttp = false) {
  const cleaned = input.trim().replace(/^stremio:\/\//i, 'https://')
  const url = new URL(cleaned, base)
  const isLocalHttp = url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  if ((url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:') && !isLocalHttp) || url.username || url.password) {
    throw new Error('URL inválida.')
  }
  return url
}

function normalizeManifestUrl(raw: string): { manifestUrl: string; configureUrl?: string } {
  const url = httpOrHttpsUrl(raw)
  url.hash = ''
  if (/\/configure\/?$/i.test(url.pathname)) {
    const configureUrl = url.href
    url.pathname = url.pathname.replace(/\/configure\/?$/i, '/manifest.json')
    return { manifestUrl: url.href, configureUrl }
  }
  if (!/\/manifest\.json$/i.test(url.pathname) && (url.pathname === '/' || url.pathname === '')) {
    url.pathname = '/manifest.json'
  }
  return { manifestUrl: url.href }
}

function applyProxy(targetUrl: string, proxy: string) {
  const trimmed = proxy.trim()
  if (!trimmed || targetUrl.startsWith('/api/proxy')) return targetUrl
  if (trimmed.includes('{url}')) return trimmed.replace('{url}', encodeURIComponent(targetUrl))
  if (trimmed.endsWith('=') || trimmed.endsWith('?')) return `${trimmed}${encodeURIComponent(targetUrl)}`
  return `${trimmed.replace(/\/+$/, '')}/${targetUrl}`
}

async function fetchJson<T>(targetUrl: string, proxy: string, timeoutMs = 12000, signal?: AbortSignal): Promise<T> {
  const finalUrl = applyProxy(targetUrl, proxy)
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const response = await fetch(finalUrl, { credentials: 'omit', redirect: 'follow', signal: controller.signal })
    if (!response.ok) throw new Error(`Error ${response.status}`)
    return (await response.json()) as T
  } finally {
    window.clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

function stremioEndpoint(manifestUrl: string, resourcePath: string) {
  const parsed = new URL(manifestUrl)
  const basePath = parsed.pathname.replace(/\/manifest\.json$/i, '').replace(/\/+$/, '')
  const cleanResource = resourcePath.replace(/^\/+/, '')
  return `${parsed.origin}${basePath}/${cleanResource}${parsed.search}`
}

function supportsResource(manifest: StremioManifest, resourceName: string, type?: string, id?: string) {
  const resources = manifest.resources ?? []
  if (resourceName === 'catalog' && resources.length === 0 && (manifest.catalogs?.length ?? 0) > 0) return true
  const matches = resources.filter((entry) => (typeof entry === 'string' ? entry === resourceName : entry?.name === resourceName))
  if (!matches.length) return false
  return matches.some((entry) => {
    const entryObj = typeof entry === 'string' ? null : entry
    const types = entryObj?.types ?? manifest.types
    const prefixes = entryObj?.idPrefixes ?? manifest.idPrefixes
    const typeOk = !type || !types?.length || types.includes(type)
    const isAnimeAv1Id = Boolean(id && /^animeav1[:_-]/i.test(id))
    const prefixOk = !id || isAnimeAv1Id || !prefixes?.length || prefixes.some((prefix) => id.startsWith(prefix))
    return typeOk && prefixOk
  })
}

function inferStreamKind(streamUrl: string): 'hls' | 'video' | 'embed' {
  const lower = streamUrl.toLowerCase()
  if (/\/embed[-_/]|\.html(?:$|\?|#)/i.test(lower)) return 'embed'
  if (/\.m3u8(?:$|\?|#|&)|[?&](?:format|type)=m3u8|\/hls\//.test(lower)) return 'hls'
  return 'video'
}

function stremioKey(item: Pick<StremioMetaPreview, 'type' | 'id'>) {
  return `${item.type}:${item.id}`
}

function normalizeMetaPreview(raw: unknown, addon: StremioAddon): StremioMetaPreview | null {
  if (!raw || typeof raw !== 'object') return null
  const entry = raw as Record<string, unknown>
  if (typeof entry.id !== 'string' || !entry.id.trim() || typeof entry.name !== 'string' || !entry.name.trim()) return null
  const type = typeof entry.type === 'string' && entry.type.trim() ? entry.type.trim() : addon.manifest.types?.[0] ?? 'series'
  return {
    id: entry.id.trim(),
    type,
    name: entry.name.trim(),
    poster: typeof entry.poster === 'string' && entry.poster.trim() ? entry.poster.trim() : undefined,
    background: typeof entry.background === 'string' && entry.background.trim() ? entry.background.trim() : undefined,
    description: typeof entry.description === 'string' && entry.description.trim() ? entry.description.trim() : undefined,
    genres: Array.isArray(entry.genres) ? entry.genres.filter((g): g is string => typeof g === 'string') : undefined,
    releaseInfo: typeof entry.releaseInfo === 'string' ? entry.releaseInfo : typeof entry.year === 'number' ? String(entry.year) : undefined,
    imdbRating: typeof entry.imdbRating === 'string' || typeof entry.imdbRating === 'number' ? String(entry.imdbRating) : undefined,
    addonUrl: addon.url,
    addonName: addon.name,
  }
}

function parseAddon(data: unknown, url: string, configureUrl?: string): Addon {
  const obj = data as Record<string, unknown>
  const manifest: StremioManifest = {
    id: String(obj.id ?? url).trim(),
    name: String(obj.name ?? 'Extensión').trim().slice(0, 80),
    version: typeof obj.version === 'string' ? obj.version : undefined,
    description: typeof obj.description === 'string' ? obj.description : undefined,
    logo: typeof obj.logo === 'string' ? obj.logo : undefined,
    types: Array.isArray(obj.types) ? obj.types.filter((t): t is string => typeof t === 'string') : undefined,
    catalogs: Array.isArray(obj.catalogs) ? (obj.catalogs as StremioCatalog[]) : [],
    resources: Array.isArray(obj.resources) ? (obj.resources as StremioResource[]) : [],
    idPrefixes: Array.isArray(obj.idPrefixes) ? obj.idPrefixes.filter((p): p is string => typeof p === 'string') : undefined,
    behaviorHints: obj.behaviorHints as StremioManifest['behaviorHints'],
  }
  return {
    format: 'stremio',
    name: manifest.name,
    url,
    configureUrl: configureUrl ?? (manifest.behaviorHints?.configurable ? url.replace(/\/manifest\.json$/i, '/configure') : undefined),
    enabled: true,
    manifest,
  }
}

function getBrowseCatalogs(addon: StremioAddon) {
  if (!supportsResource(addon.manifest, 'catalog')) return []
  return (addon.manifest.catalogs ?? []).filter((cat) => !cat.extra?.some((e) => e.isRequired))
}

function getSearchCatalogs(addon: StremioAddon) {
  if (!supportsResource(addon.manifest, 'catalog')) return []
  return (addon.manifest.catalogs ?? []).filter((cat) => cat.extra?.some((e) => e.name === 'search'))
}

function formatStremioStreamLabel(stream: StremioStream, addonName: string) {
  const server = (stream.name ?? '').split('\n')[0]?.trim()
  const detail = (stream.title ?? stream.description ?? '').split('\n')[0]?.trim()
  const compact = [addonName, server, detail].filter(Boolean).join(' · ').replace(/\s+/g, ' ').trim()
  return (compact || addonName).slice(0, 64)
}

function isBlockedStream(text: string) {
  const norm = normalize(text)
  return BLOCKED_STREAM_HOSTS.some((host) => norm.includes(host))
}

function isMp4StreamOption(item: PlayableStreamOption): boolean {
  const t = normalize(item.rawLabel)
  const url = normalize(item.source.url)
  if (isBlockedStream(t) || isBlockedStream(url)) return false
  if (item.source.kind === 'embed') return false

  const hasMp4Keyword =
    t.includes('mp4') ||
    t.includes('mp4upload') ||
    t.includes('mp4 upload') ||
    /\.mp4(?:$|[?#&/])/.test(url) ||
    /[?&](?:format|ext|type)=mp4(?:&|$)/.test(url)

  const isExplicitlyOtherContainer =
    /\.m3u8(?:$|[?#&/])/.test(url) ||
    /\.webm(?:$|[?#&/])/.test(url) ||
    /\.mkv(?:$|[?#&/])/.test(url) ||
    /\.avi(?:$|[?#&/])/.test(url)

  return hasMp4Keyword && !isExplicitlyOtherContainer
}

function buildPrioritizedStreams(items: PlayableStreamOption[]): PlayableStreamOption[] {
  const safe = items.filter((item) => !isBlockedStream(item.rawLabel) && !isBlockedStream(item.source.url))
  const mp4Ranked = safe.filter(isMp4StreamOption).map((item, idx) => {
    const t = normalize(item.rawLabel)
    const isLatino = t.includes('latino') || t.includes('mx dub') || t.includes('mx latino') || /\bdub\b/.test(t)
    const tag = isLatino ? 'Español Latino' : 'Sub / Original'
    return {
      ...item,
      source: { ...item.source, kind: 'video' as const },
      label: `MP4 ${tag} · ${item.label}`.slice(0, 64),
      id: item.id || `mp4-${idx}`,
    }
  })

  const mp4Urls = new Set(mp4Ranked.map((m) => m.source.url))
  const fallbacks = safe.filter((item) => !mp4Urls.has(item.source.url))
  return [...mp4Ranked, ...fallbacks]
}

function pickBestVtt(subtitles: StremioSubtitle[] | undefined) {
  if (!subtitles?.length) return undefined
  const vtts = subtitles.filter((s) => s?.url && /\.vtt(?:$|\?|#)/i.test(s.url) && /^https?:\/\//i.test(s.url))
  if (!vtts.length) return undefined
  const es = vtts.find((s) => /^(es|spa|lat)/i.test(s.lang ?? ''))
  return (es ?? vtts[0]).url
}

function sortStremioVideos(videos: StremioVideo[]): StremioVideo[] {
  const seen = new Set<string>()
  return videos
    .filter((v) => v && typeof v.id === 'string' && v.id.trim() && !seen.has(v.id) && seen.add(v.id))
    .sort((a, b) => ((a.season === 0 ? 9999 : a.season ?? 1) - (b.season === 0 ? 9999 : b.season ?? 1)) || ((a.episode ?? a.number ?? 0) - (b.episode ?? b.number ?? 0)))
}

function episodeDisplayLabel(video: StremioVideo, index: number) {
  const num = video.episode ?? video.number ?? index + 1
  const seasonPrefix = video.season && video.season > 1 ? `T${video.season} · ` : video.season === 0 ? 'ESP · ' : ''
  return `${seasonPrefix}Ep. ${num}`
}

function AddonPanel({ addons, onChange, proxy, onProxyChange, onDismissDefault, installByUrl, dialog }: {
  addons: Addon[]
  onChange: (update: (previous: Addon[]) => Addon[]) => void
  proxy: string
  onProxyChange: (next: string) => void
  onDismissDefault: (url: string) => void
  installByUrl: (rawUrl: string, explicitConfigureUrl?: string) => Promise<Addon>
  dialog: RefObject<HTMLDialogElement | null>
}) {
  const [url, setUrl] = useState('')
  const [feedback, setFeedback] = useState('')
  const [loading, setLoading] = useState(false)
  const activeCount = addons.filter((a) => a.enabled).length
  const action = 'min-h-10 rounded-lg border border-line px-3 text-sm font-bold text-ink hover:border-accent hover:text-accent'

  async function install(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    setLoading(true); setFeedback('')
    try {
      const addon = await installByUrl(url)
      setUrl('')
      setFeedback(`${addon.name} instalada.`)
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Error al instalar.')
    } finally {
      setLoading(false)
    }
  }

  return <dialog ref={dialog} id="addon-panel" aria-labelledby="addons-title" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }} className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-[560px] overflow-y-auto border-l border-line bg-canvas p-0 text-ink backdrop:bg-black/75 backdrop:backdrop-blur-sm motion-safe:open:animate-drawer-in">
    <div className="min-h-full">
      <div className="flex items-start justify-between gap-3 border-b border-line bg-panel px-5 py-5">
        <div className="flex items-start gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-accent/15 text-accent"><Icon name="addon" size={22} /></span>
          <div><h2 id="addons-title" className="font-display text-4xl leading-none font-bold uppercase">Extensiones</h2><p className="mt-2 text-sm text-muted">Proxy local activo para evitar CORS.</p></div>
        </div>
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Cerrar extensiones" className="grid size-11 place-items-center rounded-lg border border-line text-muted hover:text-accent"><Icon name="close" /></button>
      </div>
      <div className="space-y-6 px-5 py-6">
        <form onSubmit={install} className="rounded-2xl border border-line bg-panel p-4">
          <h3 className="font-display text-2xl font-bold uppercase">Instalar manifiesto</h3>
          <input type="url" required value={url} onChange={(e) => setUrl(e.target.value)} className={`${playerField} mt-3`} placeholder="https://servidor.com/manifest.json" />
          <button disabled={loading} type="submit" className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 text-sm font-extrabold text-[#190b04] hover:bg-[#ff865f]"><Icon name="plus" size={17} />{loading ? 'Instalando…' : 'Instalar'}</button>
          {feedback && <p className="mt-2 text-sm">{feedback}</p>}
          <div className="mt-4 border-t border-line pt-3">
            <input type="text" value={proxy} onChange={(e) => onProxyChange(e.target.value)} className={playerField} placeholder="/api/proxy?url=" />
          </div>
        </form>
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-2xl font-bold uppercase">Instalados ({addons.length})</h3>
            <span className="rounded-md border border-line px-2.5 py-1 text-xs font-bold text-muted">{activeCount} activos</span>
          </div>
          <ul className="grid gap-2">
            {addons.map((addon) => <li key={addon.url} className="rounded-xl border border-line bg-panel p-3.5">
              <p className="font-bold">{addon.name}</p>
              <p className="text-xs text-muted">{addon.url}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" className={action} onClick={() => onChange((prev) => prev.map((item) => item.url === addon.url ? { ...item, enabled: !item.enabled } : item))}>{addon.enabled ? 'Desactivar' : 'Activar'}</button>
                <button type="button" className={action} onClick={() => { onDismissDefault(addon.url); onChange((prev) => prev.filter((item) => item.url !== addon.url)) }}>Eliminar</button>
              </div>
            </li>)}
          </ul>
        </section>
      </div>
    </div>
  </dialog>
}

type StremioPlayback = { title: string; image: string; type: string; itemId: string; episodes: StremioVideo[]; initial: number; addons: StremioAddon[]; proxy: string }

function WazaPlayer({
  stremio,
  initialProgress,
  onProgress,
}: {
  stremio: StremioPlayback
  initialProgress?: WatchProgress
  onProgress?: (progress: WatchProgress) => void
}) {
  const [chapter, setChapter] = useState(initialProgress?.episodeIndex ?? stremio.initial ?? 0)
  const [choice, setSourceId] = useState(initialProgress?.sourceId ?? '')
  const [custom, setCustom] = useState<Partial<Record<number, MediaSource>>>({})
  const [track, setTrack] = useState<Partial<Record<number, string>>>({})
  const [kind, setKind] = useState<ExternalKind>('video')
  const [url, setUrl] = useState('')
  const [notice, setNotice] = useState('')
  const [started, setStarted] = useState(false)
  const [useProxyForVideo, setUseProxyForVideo] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [levels, setLevels] = useState<{ index: number; label: string }[]>([])
  const [quality, setQuality] = useState(-1)
  const [retriedAsHls, setRetriedAsHls] = useState(false)
  const [retriedDirect, setRetriedDirect] = useState(false)
  const [stremioStreams, setStremioStreams] = useState<PlayableStreamOption[]>([])
  const [streamsLoading, setStreamsLoading] = useState(false)
  const [translatedEpTitle, setTranslatedEpTitle] = useState('')

  const [liveTime, setLiveTime] = useState(initialProgress?.currentTime ?? 0)
  const [liveDuration, setLiveDuration] = useState(initialProgress?.duration ?? 0)
  const [isPaused, setIsPaused] = useState(true)
  const [muted, setMuted] = useState(false)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [showHud, setShowHud] = useState(true)
  const [resumeToast, setResumeToast] = useState('')

  const containerRef = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const engine = useRef<import('hls.js').default | null>(null)
  const hideHudTimer = useRef<number | null>(null)
  const lastSavedAtRef = useRef(0)
  const seekDoneRef = useRef(false)
  const onProgressRef = useRef(onProgress)
  const initialProgressRef = useRef(initialProgress)
  const chapterRef = useRef(chapter)
  const sourceIdRef = useRef(choice)

  onProgressRef.current = onProgress
  initialProgressRef.current = initialProgress
  chapterRef.current = chapter

  const activeStremioEp = stremio.episodes[chapter]
  const rawEpTitle = activeStremioEp?.title || activeStremioEp?.name || ''
  const current = { title: stremio.title, image: activeStremioEp?.thumbnail || stremio.image }
  const displayEpTitle = translatedEpTitle || current.title
  const count = stremio.episodes.length

  useEffect(() => {
    const controller = new AbortController()
    setTranslatedEpTitle(rawEpTitle)
    if (rawEpTitle) {
      void translateToEs(rawEpTitle, controller.signal).then((esText) => {
        if (!controller.signal.aborted) setTranslatedEpTitle(esText)
      })
    }
    return () => controller.abort()
  }, [rawEpTitle])

  const addonKey = useMemo(
    () => stremio.addons.filter((a) => a.enabled).map((a) => `${a.url}|${a.enabled}`).join(';'),
    [stremio.addons],
  )

  useEffect(() => {
    if (!activeStremioEp) return
    const controller = new AbortController()
    const compatible = stremio.addons.filter((addon) => addon.enabled && supportsResource(addon.manifest, 'stream', stremio.type, activeStremioEp.id))
    setStremioStreams([])
    if (!compatible.length) { setStreamsLoading(false); return }
    setStreamsLoading(true)
    const path = `stream/${encodeURIComponent(stremio.type)}/${encodeURIComponent(activeStremioEp.id)}.json`
    void Promise.allSettled(
      compatible.map(async (addon) => {
        const data = await fetchJson<{ streams?: StremioStream[] }>(stremioEndpoint(addon.url, path), stremio.proxy, 15000, controller.signal)
        return { addon, streams: Array.isArray(data.streams) ? data.streams : [] }
      }),
    ).then((results) => {
      if (controller.signal.aborted) return
      const rawPlayable: PlayableStreamOption[] = []
      results.forEach((res, addonIdx) => {
        if (res.status !== 'fulfilled') return
        const { addon, streams } = res.value
        streams.forEach((stream, idx) => {
          const label = formatStremioStreamLabel(stream, addon.name)
          const directUrl = typeof stream.url === 'string' && /^https?:\/\//i.test(stream.url.trim())
            ? stream.url.trim()
            : typeof stream.externalUrl === 'string' && /^https?:\/\//i.test(stream.externalUrl.trim())
              ? stream.externalUrl.trim()
              : ''
          if (directUrl) {
            const kind = stream.externalUrl && !stream.url ? 'embed' : inferStreamKind(directUrl)
            rawPlayable.push({
              id: `stremio-${addonIdx}-${idx}`,
              label,
              rawLabel: `${label} ${directUrl}`,
              source: { kind, url: directUrl },
              subtitle: pickBestVtt(stream.subtitles),
              hasProxyHeaders: Boolean(stream.behaviorHints?.proxyHeaders),
            })
          }
        })
      })
      setStremioStreams(buildPrioritizedStreams(rawPlayable))
      setStreamsLoading(false)
    })
    return () => controller.abort()
  }, [stremio.type, stremio.proxy, addonKey, activeStremioEp?.id])

  const options = useMemo(
    () => [
      ...stremioStreams.map((s) => ({ id: s.id, label: s.label, source: s.source, subtitle: s.subtitle })),
      ...(custom[chapter] ? [{ id: 'custom', label: 'Fuente externa', source: custom[chapter], subtitle: undefined }] : []),
    ],
    [stremioStreams, custom, chapter],
  )
  const activeOption = options.find((o) => o.id === choice) ?? options[0]
  const sourceId = activeOption?.id ?? ''
  sourceIdRef.current = sourceId
  const selected = activeOption?.source
  const rawUrl = selected?.url ?? ''
  const isEmbed = selected?.kind === 'embed'
  const effectiveUrl = useMemo(() => {
    if (!rawUrl || isEmbed) return rawUrl
    if (useProxyForVideo && stremio.proxy && !retriedDirect) return applyProxy(rawUrl, stremio.proxy)
    return rawUrl
  }, [rawUrl, isEmbed, useProxyForVideo, stremio.proxy, retriedDirect])

  const effectiveIsHls = Boolean(selected && !isEmbed && (selected.kind === 'hls' || retriedAsHls))
  const allowHlsFallback = Boolean(selected && selected.kind === 'video' && !retriedAsHls && !/\.(mp4|webm|ogg|mov)(?:$|\?|#)/i.test(rawUrl))
  const subtitles = track[chapter] ?? activeOption?.subtitle

  const emitProgress = useCallback((force = false, overrideIndex?: number, overrideEp?: StremioVideo, overrideTime?: number) => {
    const cb = onProgressRef.current
    if (!cb) return
    const idx = overrideIndex ?? chapterRef.current
    const ep = overrideEp ?? stremio.episodes[idx]
    if (!ep) return
    const el = video.current
    const saved = initialProgressRef.current
    const rawTime = overrideTime !== undefined
      ? overrideTime
      : el
        ? el.currentTime
        : (overrideIndex !== undefined ? 0 : saved?.episodeIndex === idx ? saved.currentTime : 0)

    if (overrideTime === undefined && saved && saved.episodeIndex === idx && saved.currentTime > 10 && rawTime < 1) return

    const duration = el && Number.isFinite(el.duration)
      ? el.duration
      : (overrideIndex !== undefined ? 0 : saved?.episodeIndex === idx ? saved.duration : 0)
    const now = Date.now()
    if (!force && now - lastSavedAtRef.current < 3000) return
    lastSavedAtRef.current = now
    cb({
      episodeIndex: idx,
      episodeId: ep.id,
      episodeLabel: episodeDisplayLabel(ep, idx),
      currentTime: rawTime,
      duration,
      sourceId: sourceIdRef.current || undefined,
      updatedAt: now,
    })
  }, [stremio.episodes])

  const applySavedTimestamp = useCallback((element: HTMLVideoElement) => {
    const saved = initialProgressRef.current
    const idx = chapterRef.current
    if (seekDoneRef.current || !saved || saved.episodeIndex !== idx || saved.currentTime <= 2) return
    if (Number.isFinite(element.duration) && element.duration > 0 && saved.currentTime >= element.duration - 5) return
    try {
      element.currentTime = saved.currentTime
      seekDoneRef.current = true
      setLiveTime(saved.currentTime)
      setResumeToast(`Continuaste en ${formatTime(saved.currentTime)}`)
      window.setTimeout(() => setResumeToast(''), 3000)
    } catch {
      seekDoneRef.current = false
    }
  }, [])

  const move = useCallback((nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= count || nextIndex === chapter) return
    emitProgress(true)
    seekDoneRef.current = false
    setStarted(false); setError(''); setCopied(false); setRetriedAsHls(false); setRetriedDirect(false); setLoading(false); setLevels([]); setQuality(-1)
    setChapter(nextIndex); setSourceId(''); setNotice(''); setLiveTime(0); setLiveDuration(0)
    emitProgress(true, nextIndex, stremio.episodes[nextIndex], 0)
  }, [chapter, count, emitProgress, stremio.episodes])

  const revealHud = useCallback(() => {
    setShowHud(true)
    if (hideHudTimer.current) window.clearTimeout(hideHudTimer.current)
    hideHudTimer.current = window.setTimeout(() => {
      if (video.current && !video.current.paused) setShowHud(false)
    }, 3000)
  }, [])

  const toggleHud = useCallback(() => {
    setShowHud((visible) => {
      const next = !visible
      if (hideHudTimer.current) window.clearTimeout(hideHudTimer.current)
      if (next) {
        hideHudTimer.current = window.setTimeout(() => {
          if (video.current && !video.current.paused) setShowHud(false)
        }, 3000)
      }
      return next
    })
  }, [])

  useEffect(() => {
    const flushOnLeave = () => emitProgress(true)
    window.addEventListener('pagehide', flushOnLeave)
    window.addEventListener('beforeunload', flushOnLeave)
    return () => {
      flushOnLeave()
      window.removeEventListener('pagehide', flushOnLeave)
      window.removeEventListener('beforeunload', flushOnLeave)
    }
  }, [emitProgress])

  useEffect(() => {
    if (!started || !effectiveUrl || isEmbed) return
    const element = video.current
    if (!element) return
    let disposed = false
    let hls: import('hls.js').default | null = null

    element.muted = muted
    element.playbackRate = playbackRate

    const failed = () => {
      if (disposed) return
      if (useProxyForVideo && stremio.proxy && !retriedDirect) { setRetriedDirect(true); return }
      if (allowHlsFallback) { setRetriedAsHls(true); return }
      setLoading(false)
      setError('No se pudo cargar el vídeo.')
    }
    const ready = () => {
      if (disposed) return
      setLoading(false)
      setError('')
      if (Number.isFinite(element.duration)) setLiveDuration(element.duration)
      applySavedTimestamp(element)
      void element.play().catch(() => { /* ignore */ })
    }
    const onCanPlay = () => applySavedTimestamp(element)
    const onTimeUpdate = () => {
      setLiveTime(element.currentTime)
      if (Number.isFinite(element.duration)) setLiveDuration(element.duration)
      emitProgress(false)
    }
    const onSeeked = () => { setLiveTime(element.currentTime); emitProgress(true) }
    const onPlay = () => { setIsPaused(false); revealHud() }
    const onPause = () => { setIsPaused(true); setShowHud(true); emitProgress(true) }
    const onEnded = () => {
      setIsPaused(true)
      setShowHud(true)
      emitProgress(true, chapterRef.current, activeStremioEp, 0)
      if (chapterRef.current + 1 < count) move(chapterRef.current + 1)
    }
    const onWebkitEndFullscreen = () => {
      setLiveTime(element.currentTime)
      setIsPaused(element.paused)
      setShowHud(true)
      emitProgress(true)
    }

    element.addEventListener('error', failed)
    element.addEventListener('loadedmetadata', ready, { once: true })
    element.addEventListener('canplay', onCanPlay, { once: true })
    element.addEventListener('timeupdate', onTimeUpdate)
    element.addEventListener('seeked', onSeeked)
    element.addEventListener('play', onPlay)
    element.addEventListener('pause', onPause)
    element.addEventListener('ended', onEnded)
    element.addEventListener('webkitendfullscreen', onWebkitEndFullscreen)

    if (!effectiveIsHls) { element.src = effectiveUrl; element.load() }
    else {
      void import('hls.js').then(({ default: Hls }) => {
        if (disposed) return
        if (!Hls.isSupported()) {
          if (element.canPlayType('application/vnd.apple.mpegurl')) { element.src = effectiveUrl; element.load() }
          else { setLoading(false); setError('Este navegador no admite HLS.') }
          return
        }
        hls = new Hls()
        engine.current = hls
        hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => setLevels(data.levels.map((l, i) => ({ index: i, label: `${l.height ? `${l.height}p · ` : ''}${(l.bitrate / 1_000_000).toLocaleString('es', { maximumFractionDigits: 2 })} Mbps` }))))
        hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) failed() })
        hls.loadSource(effectiveUrl)
        hls.attachMedia(element)
      }).catch(failed)
    }
    return () => {
      disposed = true
      element.removeEventListener('error', failed)
      element.removeEventListener('loadedmetadata', ready)
      element.removeEventListener('canplay', onCanPlay)
      element.removeEventListener('timeupdate', onTimeUpdate)
      element.removeEventListener('seeked', onSeeked)
      element.removeEventListener('play', onPlay)
      element.removeEventListener('pause', onPause)
      element.removeEventListener('ended', onEnded)
      element.removeEventListener('webkitendfullscreen', onWebkitEndFullscreen)
      hls?.destroy()
      engine.current = null
      element.removeAttribute('src')
      element.load()
    }
  }, [effectiveUrl, effectiveIsHls, started, allowHlsFallback, isEmbed, useProxyForVideo, stremio.proxy, retriedDirect, emitProgress, applySavedTimestamp, activeStremioEp, count, move, revealHud, muted, playbackRate])

  function togglePlay() {
    const el = video.current
    if (!el) return
    if (el.paused) void el.play().catch(() => {})
    else el.pause()
    revealHud()
  }

  function seekTo(sec: number) {
    const el = video.current
    if (!el || !Number.isFinite(sec)) return
    const clamped = Math.max(0, Math.min(el.duration || liveDuration || Infinity, sec))
    el.currentTime = clamped
    setLiveTime(clamped)
    emitProgress(true)
    revealHud()
  }

  function toggleFullscreen() {
    const el = video.current as (HTMLVideoElement & {
      webkitEnterFullscreen?: () => void
      webkitDisplayingFullscreen?: boolean
    }) | null
    const container = containerRef.current as (HTMLDivElement & {
      webkitRequestFullscreen?: () => Promise<void>
    }) | null
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void>
      webkitFullscreenElement?: Element
    }

    if (el?.webkitEnterFullscreen) {
      try {
        if (el.webkitDisplayingFullscreen) return
        el.webkitEnterFullscreen()
        return
      } catch {
        // Fallback to standard fullscreen APIs.
      }
    }

    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => {})
      else if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen().catch(() => {})
      return
    }

    if (container?.requestFullscreen) {
      void container.requestFullscreen().catch(() => {})
    } else if (container?.webkitRequestFullscreen) {
      void container.webkitRequestFullscreen().catch(() => {})
    }
    revealHud()
  }

  function preparePlayback() {
    seekDoneRef.current = false
    setLevels([]); setQuality(-1); setError(''); setCopied(false); setRetriedAsHls(false); setRetriedDirect(false); setLoading(!isEmbed); setStarted(true)
    setShowHud(true)
  }

  function addExternal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const address = httpOrHttpsUrl(url, undefined, true)
      if (kind === 'vtt') { setTrack((p) => ({ ...p, [chapter]: address.href })); setNotice('Subtítulos añadidos.') }
      else { setCustom((p) => ({ ...p, [chapter]: { kind, url: address.href } })); setSourceId('custom'); preparePlayback() }
      setUrl('')
    } catch { setNotice('URL inválida.') }
  }

  const canResume = Boolean(initialProgress && initialProgress.episodeIndex === chapter && initialProgress.currentTime > 2 && selected && !isEmbed)
  const hudVisible = showHud || isPaused

  return <section className="mt-5 grid gap-4 min-[850px]:grid-cols-[minmax(0,2fr)_minmax(250px,1fr)]">
    <div
      ref={containerRef}
      onMouseMove={revealHud}
      className="min-w-0 overflow-hidden rounded-2xl border border-line bg-black"
    >
      <div className="relative isolate aspect-video overflow-hidden bg-black">
        {started && isEmbed ? (
          <iframe src={rawUrl} title={current.title} className="absolute inset-0 size-full border-0" allowFullScreen />
        ) : (
          <video
            ref={video}
            key={subtitles}
            playsInline
            preload="metadata"
            crossOrigin={subtitles ? 'anonymous' : undefined}
            onClick={toggleHud}
            className={`absolute inset-0 size-full cursor-pointer object-contain ${started ? '' : 'invisible'}`}
          >
            {subtitles && <track kind="subtitles" label="Subtítulos" srcLang="es" src={subtitles} default />}
          </video>
        )}

        {resumeToast && started && (
          <div className="pointer-events-none absolute top-3 right-3 z-20 rounded-md bg-black/80 px-2.5 py-1 text-xs font-bold text-accent">
            {resumeToast}
          </div>
        )}

        {started && !isEmbed && (
          <div
            onClick={toggleHud}
            className={`absolute inset-0 z-10 flex flex-col justify-between transition-opacity duration-200 ${hudVisible ? 'opacity-100' : 'opacity-0'}`}
          >
            <div className={`bg-linear-to-b from-black/85 via-black/40 to-transparent px-2.5 pt-2 pb-4 sm:px-4 sm:pt-3 ${hudVisible ? '' : 'pointer-events-none'}`}>
              <p className="truncate text-[11px] font-bold text-white sm:text-sm">{current.title}</p>
              <p className="hidden truncate text-xs text-white/75 sm:block">{episodeDisplayLabel(activeStremioEp!, chapter)} · {displayEpTitle}</p>
            </div>

            <div className={`flex items-center justify-center gap-3 sm:gap-10 ${hudVisible ? '' : 'pointer-events-none'}`}>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); seekTo(liveTime - 10) }}
                aria-label="Retroceder 10 segundos"
                className="grid size-9 shrink-0 place-items-center rounded-full bg-black/65 text-[10px] font-extrabold text-white sm:size-12 sm:text-xs"
              >
                -10s
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); togglePlay() }}
                aria-label={isPaused ? 'Reproducir' : 'Pausar'}
                className="grid size-12 shrink-0 place-items-center rounded-full bg-black/75 text-white hover:bg-accent hover:text-[#190b04] sm:size-16"
              >
                {isPaused ? <Icon name="play" size={24} /> : (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></svg>
                )}
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); seekTo(liveTime + 10) }}
                aria-label="Adelantar 10 segundos"
                className="grid size-9 shrink-0 place-items-center rounded-full bg-black/65 text-[10px] font-extrabold text-white sm:size-12 sm:text-xs"
              >
                +10s
              </button>
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className={`bg-linear-to-t from-black/95 via-black/75 to-transparent px-2 pt-4 pb-1.5 sm:px-4 sm:pb-3 ${hudVisible ? '' : 'pointer-events-none'}`}
            >
              <input
                type="range"
                aria-label="Progreso del episodio"
                min={0}
                max={liveDuration || 100}
                step={0.5}
                value={liveTime}
                onChange={(e) => seekTo(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-accent"
              />
              <div className="mt-1 flex items-center justify-between gap-1 text-[10px] font-semibold text-white sm:text-xs">
                <span className="shrink-0 font-mono">{formatTime(liveTime) || '0:00'}/{formatTime(liveDuration) || '--:--'}</span>
                <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setMuted((m) => !m); revealHud() }}
                    className="rounded px-1.5 py-0.5 text-white/90 hover:bg-white/15 sm:px-2 sm:py-1"
                  >
                    {muted ? 'Mute' : 'Audio'}
                  </button>
                  <select
                    aria-label="Velocidad"
                    value={playbackRate}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const r = Number(e.target.value)
                      setPlaybackRate(r)
                      if (video.current) video.current.playbackRate = r
                      revealHud()
                    }}
                    className="rounded bg-black/75 px-1 py-0.5 text-white sm:px-1.5 sm:py-1"
                  >
                    <option value={1}>1x</option>
                    <option value={1.25}>1.25x</option>
                    <option value={1.5}>1.5x</option>
                    <option value={2}>2x</option>
                  </select>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); toggleFullscreen() }}
                    aria-label="Pantalla completa"
                    className="flex shrink-0 items-center gap-1 rounded bg-white/15 px-1.5 py-0.5 font-bold text-white hover:bg-accent hover:text-[#190b04] sm:px-2 sm:py-1"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" /></svg>
                    <span className="hidden sm:inline">Full</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {!started && <>
          <Art key={current.image} src={current.image} color="#4a2922" className="absolute inset-0 -z-20 size-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-linear-to-t from-black/80 via-transparent to-black/25" />
          <div className="absolute inset-0 grid place-items-center">
            {selected ? (
              <div className="flex flex-col items-center gap-2.5">
                <button type="button" onClick={preparePlayback} className="grid size-16 place-items-center rounded-full bg-accent text-[#190b04] hover:bg-[#ff865f]"><Icon name="play" size={30} /></button>
                {canResume && <button type="button" onClick={preparePlayback} className="rounded-lg border border-white/25 bg-[#0b0c10]/90 px-3 py-1.5 text-xs font-bold text-accent">Continuar en {formatTime(initialProgress!.currentTime)}</button>}
              </div>
            ) : (
              <p className="mx-4 rounded-lg bg-canvas/90 px-3 py-2 text-sm">{streamsLoading ? 'Buscando streams…' : 'Sin streams disponibles para este episodio.'}</p>
            )}
          </div>
          <div className="pointer-events-none absolute bottom-3 left-4">
            <span className="text-xs font-extrabold tracking-widest text-[#ff966f] uppercase">{episodeDisplayLabel(activeStremioEp!, chapter)}</span>
            <p className="font-display text-3xl leading-none font-bold text-white uppercase">{displayEpTitle}</p>
          </div>
        </>}
      </div>

      {(loading || error) && <div className="border-t border-line px-4 py-3 text-sm text-muted">
        <p>{error || 'Cargando fuente…'}</p>
        {error && rawUrl && <div className="mt-2 flex gap-2">
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(rawUrl); setCopied(true) }} className="flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 text-xs font-bold text-ink"><Icon name="copy" size={14} />{copied ? 'Copiado' : 'Copiar enlace'}</button>
          <a href={rawUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 text-xs font-bold text-ink"><Icon name="external" size={14} />Abrir directo</a>
        </div>}
      </div>}
      <nav className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-t border-line bg-panel p-3">
        <button type="button" disabled={chapter === 0} onClick={() => move(chapter - 1)} className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 text-sm font-bold whitespace-nowrap disabled:text-muted"><Icon name="left" size={17} />Anterior</button>
        <div className="min-w-0 text-center">
          <p className="truncate text-sm font-bold">{displayEpTitle}</p>
          <p className="text-xs text-muted">{episodeDisplayLabel(activeStremioEp!, chapter)} de {count}</p>
        </div>
        <button type="button" disabled={chapter >= count - 1} onClick={() => move(chapter + 1)} className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 text-sm font-bold whitespace-nowrap disabled:text-muted">Siguiente<Icon name="right" size={17} /></button>
      </nav>
    </div>

    <div className="min-w-0 self-start rounded-2xl border border-line bg-panel p-4">
      <h3 className="font-display text-2xl font-bold uppercase">Fuente y calidad</h3>
      <div className="mt-3 grid gap-3">
        <select className={playerField} value={sourceId} disabled={!options.length} onChange={(e) => { setSourceId(e.target.value); setRetriedAsHls(false); setRetriedDirect(false); if (started) preparePlayback() }}>
          {!options.length && <option value="">{streamsLoading ? 'Buscando…' : 'Sin fuentes'}</option>}
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <select className={playerField} value={quality} disabled={!effectiveIsHls || levels.length < 2} onChange={(e) => { const n = Number(e.target.value); if (engine.current) engine.current.loadLevel = n; setQuality(n) }}>
          <option value={-1}>{!selected ? 'No disponible' : isEmbed ? 'Embed' : effectiveIsHls ? 'Automática' : 'Original'}</option>
          {levels.map((l) => <option key={l.index} value={l.index}>{l.label}</option>)}
        </select>
        {stremio.proxy && !isEmbed && (
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs font-bold">
            <input type="checkbox" checked={useProxyForVideo} onChange={(e) => { setUseProxyForVideo(e.target.checked); setRetriedDirect(false); if (started) preparePlayback() }} className="accent-accent" />
            Usar proxy local para vídeo
          </label>
        )}
      </div>
      <form onSubmit={addExternal} className="mt-4 grid gap-2 border-t border-line pt-4">
        <select className={playerField} value={kind} onChange={(e) => setKind(e.target.value as ExternalKind)}>
          <option value="video">MP4 / WebM</option>
          <option value="hls">HLS (.m3u8)</option>
          <option value="embed">Embed</option>
          <option value="vtt">Subtítulos (.vtt)</option>
        </select>
        <input type="url" className={playerField} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" required />
        <button type="submit" className="min-h-11 rounded-lg bg-accent text-sm font-extrabold text-[#190b04]">Cargar</button>
        {notice && <p className="text-xs text-muted">{notice}</p>}
      </form>
    </div>
  </section>
}

export default function App() {
  const [view, setView] = useState<View>('Inicio')
  const [query, setQuery] = useState('')
  const [savedStremio, setSavedStremio] = useState<StremioMetaPreview[]>(() => readStorage<StremioMetaPreview[]>(STORAGE_KEYS.savedStremio, []))
  const [history, setHistory] = useState<StremioMetaPreview[]>(() => readStorage<StremioMetaPreview[]>(STORAGE_KEYS.history, []))
  const [progressMap, setProgressMap] = useState<Record<string, WatchProgress>>(() => readStorage<Record<string, WatchProgress>>(STORAGE_KEYS.progress, {}))
  const [addons, setAddons] = useState<Addon[]>(() => readStorage<Addon[]>(STORAGE_KEYS.addons, []))
  const [proxy, setProxy] = useState<string>(() => readStorage<string>(STORAGE_KEYS.proxy, DEFAULT_LOCAL_PROXY))
  const [dismissedDefaults, setDismissedDefaults] = useState<string[]>(() => readStorage<string[]>(STORAGE_KEYS.dismissedDefaults, []))
  const [details, setDetails] = useState<Details | null>(null)

  const [stremioCatalog, setStremioCatalog] = useState<StremioMetaPreview[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [stremioSearchResults, setStremioSearchResults] = useState<StremioMetaPreview[]>([])
  const [stremioMetaEpisodes, setStremioMetaEpisodes] = useState<StremioVideo[]>([])
  const [stremioMetaLoading, setStremioMetaLoading] = useState(false)
  const [stremioMetaDesc, setStremioMetaDesc] = useState('')

  const search = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const addonDialog = useRef<HTMLDialogElement>(null)
  const seededDefaultsRef = useRef(false)

  useEffect(() => { writeStorage(STORAGE_KEYS.savedStremio, savedStremio) }, [savedStremio])
  useEffect(() => { writeStorage(STORAGE_KEYS.history, history) }, [history])
  useEffect(() => { writeStorage(STORAGE_KEYS.progress, progressMap) }, [progressMap])
  useEffect(() => { writeStorage(STORAGE_KEYS.addons, addons) }, [addons])
  useEffect(() => { writeStorage(STORAGE_KEYS.proxy, proxy) }, [proxy])
  useEffect(() => { writeStorage(STORAGE_KEYS.dismissedDefaults, dismissedDefaults) }, [dismissedDefaults])

  async function installByUrl(rawUrl: string, explicitConfigureUrl?: string): Promise<Addon> {
    const normalized = normalizeManifestUrl(rawUrl)
    const data = await fetchJson<unknown>(normalized.manifestUrl, proxy)
    const addon = parseAddon(data, normalized.manifestUrl, explicitConfigureUrl ?? normalized.configureUrl)
    setAddons((prev) => {
      const idx = prev.findIndex((i) => i.url === addon.url)
      if (idx === -1) return [...prev, addon]
      const copy = [...prev]
      copy[idx] = { ...addon, enabled: prev[idx].enabled }
      return copy
    })
    setDismissedDefaults((prev) => prev.filter((u) => u !== addon.url))
    return addon
  }

  useEffect(() => {
    if (seededDefaultsRef.current || !DEFAULT_ADDON_URLS.length) return
    seededDefaultsRef.current = true

    const currentAddons = readStorage<Addon[]>(STORAGE_KEYS.addons, [])
    const dismissed = readStorage<string[]>(STORAGE_KEYS.dismissedDefaults, [])
    const missing = DEFAULT_ADDON_URLS.filter(
      (u) => !dismissed.includes(u) && !currentAddons.some((a) => a.url === u),
    )
    if (!missing.length) return

    let cancelled = false
    void Promise.allSettled(
      missing.map(async (rawUrl) => {
        const normalized = normalizeManifestUrl(rawUrl)
        const data = await fetchJson<unknown>(normalized.manifestUrl, proxy)
        return parseAddon(data, normalized.manifestUrl, normalized.configureUrl)
      }),
    ).then((results) => {
      if (cancelled) return
      const installed = results
        .filter((r): r is PromiseFulfilledResult<Addon> => r.status === 'fulfilled')
        .map((r) => r.value)
      if (!installed.length) return
      setAddons((prev) => {
        const map = new Map(prev.map((a) => [a.url, a]))
        for (const addon of installed) {
          if (!map.has(addon.url)) map.set(addon.url, addon)
        }
        return [...map.values()]
      })
    })

    return () => {
      cancelled = true
    }
  }, [proxy])

  const activeStremioAddons = useMemo(() => addons.filter((a): a is StremioAddon => a.format === 'stremio' && a.enabled), [addons])

  useEffect(() => {
    if (!activeStremioAddons.length) { setStremioCatalog([]); setCatalogLoading(false); return }
    const controller = new AbortController()
    const tasks = activeStremioAddons.flatMap((addon) => getBrowseCatalogs(addon).map((cat) => ({ addon, cat })))
    if (!tasks.length) { setStremioCatalog([]); setCatalogLoading(false); return }
    setCatalogLoading(true)
    void Promise.allSettled(tasks.map(async ({ addon, cat }) => {
      const data = await fetchJson<{ metas?: unknown[] }>(stremioEndpoint(addon.url, `catalog/${encodeURIComponent(cat.type)}/${encodeURIComponent(cat.id)}.json`), proxy, 12000, controller.signal)
      return (Array.isArray(data.metas) ? data.metas : []).map((m) => normalizeMetaPreview(m, addon)).filter((m): m is StremioMetaPreview => Boolean(m))
    })).then((results) => {
      if (controller.signal.aborted) return
      const merged: StremioMetaPreview[] = []
      const seen = new Set<string>()
      results.forEach((r) => { if (r.status !== 'fulfilled') return; r.value.forEach((item) => { const k = stremioKey(item); if (!seen.has(k)) { seen.add(k); merged.push(item) } }) })
      setStremioCatalog(merged); setCatalogLoading(false)
    })
    return () => controller.abort()
  }, [activeStremioAddons, proxy])

  useEffect(() => {
    const trimmed = query.trim()
    if (!trimmed || !activeStremioAddons.length) { setStremioSearchResults([]); return }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      const tasks = activeStremioAddons.flatMap((addon) => getSearchCatalogs(addon).map((cat) => ({ addon, cat })))
      void Promise.allSettled(tasks.map(async ({ addon, cat }) => {
        const data = await fetchJson<{ metas?: unknown[] }>(stremioEndpoint(addon.url, `catalog/${encodeURIComponent(cat.type)}/${encodeURIComponent(cat.id)}/search=${encodeURIComponent(trimmed)}.json`), proxy, 12000, controller.signal)
        return (Array.isArray(data.metas) ? data.metas : []).map((m) => normalizeMetaPreview(m, addon)).filter((m): m is StremioMetaPreview => Boolean(m))
      })).then((results) => {
        if (controller.signal.aborted) return
        const merged: StremioMetaPreview[] = []
        const seen = new Set<string>()
        results.forEach((r) => { if (r.status !== 'fulfilled') return; r.value.forEach((item) => { const k = stremioKey(item); if (!seen.has(k)) { seen.add(k); merged.push(item) } }) })
        setStremioSearchResults(merged)
      })
    }, 350)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [query, activeStremioAddons, proxy])

  useEffect(() => {
    if (!details) { setStremioMetaEpisodes([]); setStremioMetaDesc(''); setStremioMetaLoading(false); return }
    const target = details.item
    const controller = new AbortController()
    const candidates = activeStremioAddons.filter((a) => supportsResource(a.manifest, 'meta', target.type, target.id))
    setStremioMetaDesc(target.description ?? '')
    if (target.description) void translateToEs(target.description, controller.signal).then((t) => { if (!controller.signal.aborted) setStremioMetaDesc(t) })
    setStremioMetaEpisodes([])
    if (!candidates.length) { setStremioMetaEpisodes([{ id: target.id, title: target.name, episode: 1, thumbnail: target.background ?? target.poster }]); return }
    setStremioMetaLoading(true)
    void (async () => {
      for (const candidate of candidates) {
        try {
          const data = await fetchJson<{ meta?: { description?: string; videos?: StremioVideo[] } }>(stremioEndpoint(candidate.url, `meta/${encodeURIComponent(target.type)}/${encodeURIComponent(target.id)}.json`), proxy, 12000, controller.signal)
          if (controller.signal.aborted) return
          if (data.meta?.description) { setStremioMetaDesc(data.meta.description); void translateToEs(data.meta.description, controller.signal).then((t) => { if (!controller.signal.aborted) setStremioMetaDesc(t) }) }
          const videos = Array.isArray(data.meta?.videos) ? sortStremioVideos(data.meta.videos) : []
          setStremioMetaEpisodes(videos.length ? videos : [{ id: target.id, title: target.name, episode: 1, thumbnail: target.background ?? target.poster }])
          setStremioMetaLoading(false)
          return
        } catch { /* next */ }
      }
      if (!controller.signal.aborted) { setStremioMetaEpisodes([{ id: target.id, title: target.name, episode: 1, thumbnail: target.background ?? target.poster }]); setStremioMetaLoading(false) }
    })()
    return () => controller.abort()
  }, [details, activeStremioAddons, proxy])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !dialog.current?.open && !addonDialog.current?.open && !(event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable]'))) {
        event.preventDefault(); search.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const searching = Boolean(query.trim())
  const filteredItems = view === 'Mi lista' ? savedStremio : stremioCatalog

  const orderedCatalog = useMemo(() => {
    const preferred = stremioCatalog.filter((item) => item.addonName === PREFERRED_ADDON_NAME)
    return preferred.length >= 6 ? preferred : stremioCatalog
  }, [stremioCatalog])

  const trendingItems = useMemo(() => orderedCatalog.slice(0, 6), [orderedCatalog])

  const recommendedItems = useMemo(() => {
    const trendingKeys = new Set(trendingItems.map(stremioKey))
    const rest = orderedCatalog.filter((item) => !trendingKeys.has(stremioKey(item)))
    return (rest.length >= 6 ? rest : orderedCatalog).slice(0, 6)
  }, [orderedCatalog, trendingItems])

  const searchItems = useMemo(() => {
    if (!searching) return []
    const q = normalize(query.trim())
    const localHits = stremioCatalog.filter((item) => normalize(`${item.name} ${item.genres?.join(' ') ?? ''} ${item.addonName}`).includes(q))
    const map = new Map<string, StremioMetaPreview>()
    ;[...stremioSearchResults, ...localHits].forEach((item) => map.set(stremioKey(item), item))
    return [...map.values()]
  }, [searching, query, stremioSearchResults, stremioCatalog])

  const activeDetailsKey = details ? stremioKey(details.item) : ''
  const activeProgress = activeDetailsKey ? progressMap[activeDetailsKey] : undefined
  const initialChapter = details ? (details.initialChapter ?? activeProgress?.episodeIndex ?? 0) : 0

  const stremioPlayback: StremioPlayback | undefined = details && stremioMetaEpisodes.length
    ? { title: details.item.name, image: details.item.background ?? details.item.poster ?? '', type: details.item.type, itemId: details.item.id, episodes: stremioMetaEpisodes, initial: Math.min(initialChapter, Math.max(0, stremioMetaEpisodes.length - 1)), addons: activeStremioAddons, proxy }
    : undefined

  useEffect(() => {
    if (details && !dialog.current?.open) dialog.current?.showModal()
    if (!details && dialog.current?.open) dialog.current.close()
  }, [details])

  function navigate(next: View) { setView(next); setQuery(''); window.scrollTo(0, 0) }
  function toggleSavedStremio(item: StremioMetaPreview) { const k = stremioKey(item); setSavedStremio((prev) => prev.some((x) => stremioKey(x) === k) ? prev.filter((x) => stremioKey(x) !== k) : [...prev, item]) }
  function openStremio(item: StremioMetaPreview) {
    const k = stremioKey(item)
    setDetails({ kind: 'stremio', item, initialChapter: progressMap[k]?.episodeIndex ?? 0 })
    setHistory((prev) => [item, ...prev.filter((x) => stremioKey(x) !== k)].slice(0, 12))
  }
  const handleProgress = useCallback((item: StremioMetaPreview, progress: WatchProgress) => {
    const k = stremioKey(item)
    setProgressMap((prev) => ({ ...prev, [k]: progress }))
  }, [])
  function clearRecent() { setHistory([]); setProgressMap({}) }
  const isStremioSaved = (item: StremioMetaPreview) => savedStremio.some((x) => stremioKey(x) === stremioKey(item))

  return <div className="relative min-h-screen overflow-x-hidden text-ink">
    <header className="sticky top-0 z-30 border-b border-white/12 bg-[#0a0a0a] shadow-[0_8px_28px_#0005] supports-backdrop-filter:bg-black/78 supports-backdrop-filter:backdrop-blur-xl supports-backdrop-filter:backdrop-saturate-150">
      <div className="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3 sm:px-8 lg:grid-cols-[auto_auto_minmax(140px,1fr)_auto] lg:gap-x-6 lg:px-12 xl:gap-x-10">
        <button type="button" onClick={() => navigate('Inicio')} aria-label="WAZAANIMES, inicio" className="col-start-1 row-start-1 flex min-h-[60px] w-fit items-center gap-2.5 lg:min-h-[68px]">
          <span className="grid size-9 place-items-center rounded-[10px] bg-accent text-[#170a05]"><Icon name="flame" size={23} /></span>
          <span className="font-display text-[30px] leading-none font-extrabold tracking-[.025em] uppercase">WAZA<span className="text-accent">ANIMES</span></span>
        </button>
        <nav aria-label="Principal" className="col-span-2 col-start-1 row-start-3 grid grid-cols-3 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:flex lg:gap-5 xl:gap-8">
          {(['Inicio', 'Explorar', 'Mi lista'] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-current={!searching && item === view ? 'page' : undefined}
              onClick={() => navigate(item)}
              className={`relative min-h-11 rounded-t-lg px-2 text-sm font-semibold whitespace-nowrap transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent after:content-[''] motion-safe:after:transition-transform lg:min-h-[68px] lg:rounded-none lg:after:inset-x-1 ${
                !searching && item === view
                  ? 'bg-accent/10 text-accent after:scale-x-100 lg:bg-transparent'
                  : 'text-muted after:scale-x-0 hover:bg-white/5 hover:text-white'
              }`}
            >
              {item}
            </button>
          ))}
        </nav>
        <button type="button" aria-haspopup="dialog" aria-controls="addon-panel" onClick={() => addonDialog.current?.showModal()} className="col-start-2 row-start-1 flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/6 px-3 text-sm font-bold transition-colors hover:border-accent hover:text-accent lg:col-start-4">
          <span className="text-accent"><Icon name="addon" size={17} /></span>
          Extensiones
          {activeStremioAddons.length > 0 && <span className="rounded bg-accent px-1.5 py-0.5 text-[11px] font-extrabold text-[#190b04]">{activeStremioAddons.length}</span>}
        </button>
        <div className="relative col-span-2 col-start-1 row-start-2 mb-1.5 w-full justify-self-end lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:mb-0 lg:max-w-[320px]">
          <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"><Icon name="search" size={17} /></span>
          <input ref={search} type="search" aria-label="Buscar anime o serie" placeholder="Buscar anime o serie..." value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 w-full appearance-none rounded-xl border border-white/15 bg-white/7 pr-11 pl-10 text-base text-ink transition-colors placeholder:text-muted focus:border-accent lg:text-sm [&::-webkit-search-cancel-button]:hidden" />
          {query ? <button type="button" onClick={() => { setQuery(''); search.current?.focus() }} aria-label="Borrar búsqueda" className="absolute top-0 right-0 grid size-11 place-items-center text-muted hover:text-white"><Icon name="close" size={17} /></button> : <kbd aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 hidden h-6 w-6 -translate-y-1/2 place-items-center rounded border border-[#393a43] text-sm text-muted sm:grid">/</kbd>}
        </div>
      </div>
    </header>

    <main className="mx-auto max-w-[1440px] px-3 pt-4 pb-12 sm:px-8 sm:pt-6 lg:px-12">
      {!searching && view === 'Inicio' && (
        <>
          <section className="mb-8 rounded-2xl border border-line bg-panel p-5 sm:p-7 motion-safe:animate-enter">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-extrabold tracking-widest text-accent uppercase">Hecho por mí</p>
                <h1 className="mt-1 font-display text-4xl leading-none font-extrabold uppercase sm:text-5xl">
                  Bienvenido a WAZA <span className="text-accent">ANIMES</span>
                </h1>
                <p className="mt-2 text-sm text-muted">Catálogo, progreso de episodios y reanudación automática.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href="https://instagram.com/dj.waza"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-extrabold text-[#190b04] hover:bg-[#ff865f]"
                >
                  Seguime en ig · enterate de mis actualizaciones <Icon name="external" size={15} />
                </a>
              </div>
            </div>
          </section>

          <section className="mt-2">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
              <SectionTitle icon="clock">Recientes</SectionTitle>
              <div className="ml-auto flex items-center gap-3">
                {history.length > 0 && (
                  <button type="button" onClick={clearRecent} className="min-h-10 rounded-lg border border-line bg-panel px-3 text-sm font-bold text-muted hover:border-accent hover:text-accent">
                    Limpiar
                  </button>
                )}
                <button type="button" onClick={() => navigate('Explorar')} className="flex min-h-11 items-center gap-2 text-sm font-bold text-accent hover:text-[#ffab8b]">Ver catálogo <Icon name="arrow" size={16} /></button>
              </div>
            </div>
            {history.length > 0 ? (
              <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-6 lg:gap-x-5 motion-safe:animate-enter">
                {history.map((item) => (
                  <StremioPosterCard
                    key={stremioKey(item)}
                    item={item}
                    open={() => openStremio(item)}
                    saved={isStremioSaved(item)}
                    progress={progressMap[stremioKey(item)]}
                    showEpisodeBadge
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-line bg-panel px-6 py-10 text-center text-muted">
                Aún no has visto ningún anime, empieza a ver para que aparezcan aquí.
              </div>
            )}
          </section>

          <section className="mt-9 border-t border-line pt-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <SectionTitle icon="flame">Tendencias</SectionTitle>
              <button type="button" onClick={() => navigate('Explorar')} className="flex min-h-11 items-center gap-2 text-sm font-bold text-accent hover:text-[#ffab8b]">Ver todo <Icon name="arrow" size={16} /></button>
            </div>
            {catalogLoading && !trendingItems.length ? (
              <p className="text-sm text-muted">Cargando tendencias…</p>
            ) : trendingItems.length > 0 ? (
              <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-6 lg:gap-x-5 motion-safe:animate-enter">
                {trendingItems.map((item) => (
                  <StremioPosterCard key={stremioKey(item)} item={item} open={() => openStremio(item)} saved={isStremioSaved(item)} progress={progressMap[stremioKey(item)]} />
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-line bg-panel px-6 py-8 text-center text-muted">
                Activá una extensión desde Extensiones para ver tendencias.
              </div>
            )}
          </section>

          <section className="mt-9 border-t border-line pt-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <SectionTitle icon="star">Recomendados</SectionTitle>
              <button type="button" onClick={() => navigate('Explorar')} className="flex min-h-11 items-center gap-2 text-sm font-bold text-accent hover:text-[#ffab8b]">Explorar <Icon name="arrow" size={16} /></button>
            </div>
            {catalogLoading && !recommendedItems.length ? (
              <p className="text-sm text-muted">Cargando recomendados…</p>
            ) : recommendedItems.length > 0 ? (
              <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-6 lg:gap-x-5 motion-safe:animate-enter">
                {recommendedItems.map((item) => (
                  <StremioPosterCard key={stremioKey(item)} item={item} open={() => openStremio(item)} saved={isStremioSaved(item)} progress={progressMap[stremioKey(item)]} />
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-line bg-panel px-6 py-8 text-center text-muted">
                Activá una extensión desde Extensiones para ver recomendados.
              </div>
            )}
          </section>
        </>
      )}

      {searching && (
        <section className="mt-2">
          <SectionTitle icon="search">Resultados ({searchItems.length})</SectionTitle>
          <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-6 lg:gap-x-5 motion-safe:animate-enter">
            {searchItems.map((item) => (
              <StremioPosterCard key={stremioKey(item)} item={item} open={() => openStremio(item)} saved={isStremioSaved(item)} progress={progressMap[stremioKey(item)]} />
            ))}
          </div>
        </section>
      )}

      {!searching && view !== 'Inicio' && (
        <section className="mt-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <SectionTitle icon={view === 'Mi lista' ? 'bookmark' : 'addon'}>
              {view === 'Mi lista' ? `Mi lista (${filteredItems.length})` : `Catálogo de extensiones (${filteredItems.length})`}
            </SectionTitle>
          </div>
          {catalogLoading && <p className="mb-4 text-sm text-muted">Cargando catálogo…</p>}
          <div key={view} className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-6 lg:gap-x-5 motion-safe:animate-enter">
            {filteredItems.map((item) => (
              <StremioPosterCard key={stremioKey(item)} item={item} open={() => openStremio(item)} saved={isStremioSaved(item)} progress={progressMap[stremioKey(item)]} />
            ))}
          </div>
        </section>
      )}
    </main>

    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-5 text-sm text-muted sm:px-8 lg:px-12">
        <span className="font-bold text-ink">WAZAANIMES · Hecho por mí</span>
        <a href="https://instagram.com/dj.waza" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">IG @dj.waza</a>
      </div>
    </footer>

    <AddonPanel addons={addons} onChange={setAddons} proxy={proxy} onProxyChange={setProxy} onDismissDefault={(u) => setDismissedDefaults((p) => p.includes(u) ? p : [...p, u])} installByUrl={installByUrl} dialog={addonDialog} />

    <dialog ref={dialog} onClose={() => setDetails(null)} onClick={(e) => { if (e.target === e.currentTarget) setDetails(null) }} className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-[1000px] overflow-auto rounded-2xl border border-line bg-panel p-0 text-ink backdrop:bg-black/75 backdrop:backdrop-blur-sm motion-safe:open:animate-enter">
      {details && <div>
        <div className="relative h-48 bg-canvas sm:h-56">
          <Art key={stremioKey(details.item)} src={details.item.background ?? details.item.poster ?? ''} color="#262936" className="size-full object-cover object-[center_30%]" />
          <button type="button" onClick={() => setDetails(null)} className="absolute top-3 right-3 grid size-11 place-items-center rounded-lg border border-white/30 bg-[#15161b] hover:text-accent"><Icon name="close" /></button>
        </div>
        <div className="px-5 pt-1 pb-6 sm:px-7">
          <h2 className="font-display text-4xl font-extrabold uppercase sm:text-5xl">{details.item.name}</h2>
          {stremioMetaDesc && <p className="mt-3 text-muted">{stremioMetaDesc}</p>}
          {stremioMetaLoading && <p className="mt-5 text-sm text-muted">Cargando episodios…</p>}
          {!stremioMetaLoading && stremioPlayback && (
            <WazaPlayer
              key={`stremio-${stremioKey(details.item)}-${initialChapter}`}
              stremio={stremioPlayback}
              initialProgress={activeProgress}
              onProgress={(progress) => handleProgress(details.item, progress)}
            />
          )}
          <button type="button" onClick={() => toggleSavedStremio(details.item)} className="mt-5 flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-[#190b04] hover:bg-[#ff865f]">
            <Icon name={isStremioSaved(details.item) ? 'check' : 'plus'} size={18} />
            {isStremioSaved(details.item) ? 'En mi lista' : 'Añadir a mi lista'}
          </button>
        </div>
      </div>}
    </dialog>
  </div>
}