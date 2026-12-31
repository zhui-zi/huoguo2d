import { previews as fallback } from '../.generated/fallback.ts'
import type { Kitchen } from './kitchen.ts'
import { stationImages, usedImages, type Layer } from './stationScene.ts'

type Asset = {
  layer: Layer
  file: string
  preview: HTMLImageElement
  full: HTMLImageElement
  timer?: number
  failed: boolean
}

export class KitchenArt {
  readonly sprites = stationImages()
  private active = new Map<Layer, Asset>()
  private root?: HTMLElement
  private previews = fallback
  private warming?: Promise<void>
  private attempt = 0
  constructor(private repaint: () => void) {}

  prepare() {
    this.warming ??= import('../.generated/kitchen.ts')
      .then(({ previews }) => {
        this.previews = previews
        for (const asset of this.active.values()) {
          if (asset.full.naturalWidth) continue
          const image = new Image()
          image.onload = () => {
            if (asset.full.naturalWidth || this.active.get(asset.layer) !== asset) return
            asset.preview = image
            this.display(asset, image)
          }
          image.src = previews[asset.file]
        }
      })
      .catch(() => {})
  }

  show(root: HTMLElement, pot: Kitchen) {
    this.prepare()
    this.root = root
    const files = usedImages(pot)
    const backdrop = root.querySelector<HTMLImageElement>('.copper')!
    for (const asset of this.active.values()) {
      if (files.get(asset.layer) !== asset.file || (asset.layer === 'backdrop' && asset.full !== backdrop))
        this.remove(asset)
    }
    for (const [layer, file] of files) {
      if (this.active.has(layer)) continue
      const preview = new Image()
      const full = layer === 'backdrop' ? backdrop : new Image()
      const asset = { layer, file, preview, full, failed: false }
      this.active.set(layer, asset)
      preview.onload = this.repaint
      preview.src = this.previews[file]
      this.display(asset, preview)
      this.load(asset)
    }
    this.status()
  }

  private display(asset: Asset, image: HTMLImageElement) {
    const root = this.root!
    const { layer, full } = asset
    if (layer === 'backdrop') {
      root.toggleAttribute('data-stove-ready', image === full)
      if (image === full) return
    } else this.sprites[layer] = image
    const variable = this.variable(asset)
    if (variable) root.style.setProperty(variable, 'url(' + image.src + ')')
    this.repaint()
  }

  private variable({ layer, file }: Asset) {
    if (layer === 'backdrop') return '--stove'
    if (layer === 'food') return '--raw'
    if (layer === 'garnish') return '--garnish'
    if (file.startsWith('food')) return '--' + file
  }

  private load(asset: Asset, retry = false) {
    const { layer, file, full } = asset
    asset.failed = false
    clearTimeout(asset.timer)
    const failed = () => {
      asset.failed = true
      this.status()
    }
    // Keep the preview interactive while a slow request finishes.
    asset.timer = window.setTimeout(failed, 12000)
    full.fetchPriority = layer === 'tools' ? 'low' : 'high'
    full.onload = () => {
      clearTimeout(asset.timer)
      asset.failed = false
      this.display(asset, full)
      this.status()
    }
    full.onerror = () => {
      clearTimeout(asset.timer)
      if (retry) failed()
      else asset.timer = window.setTimeout(() => this.load(asset, true), 450)
    }
    full.src = '/art/' + file + '.webp' + (retry ? '?retry=' + ++this.attempt : '')
  }

  private status() {
    this.root?.toggleAttribute(
      'data-stove-error',
      Array.from(this.active.values()).some((a) => a.failed),
    )
  }

  retry() {
    for (const asset of this.active.values()) if (asset.failed) this.load(asset, true)
    this.status()
  }

  private remove(asset: Asset) {
    clearTimeout(asset.timer)
    asset.preview.onload = asset.full.onload = asset.full.onerror = null
    const variable = this.variable(asset)
    if (variable) this.root!.style.removeProperty(variable)
    this.active.delete(asset.layer)
  }

  clear() {
    for (const asset of this.active.values()) this.remove(asset)
    this.root?.removeAttribute('data-stove-ready')
    this.root?.removeAttribute('data-stove-error')
    this.root = undefined
  }
}
