type Effect = 'tap' | 'soup' | 'cash'
type Clip = 'music' | Effect
type Voice = {
  request: AbortController
  source?: AudioBufferSourceNode
  started?: number
}

export class GameAudio {
  private context?: AudioContext
  private idle = false
  private effects = false
  private voices = new Map<Clip, Voice>()
  private buffers = new Map<Clip, AudioBuffer>()
  private offset = 0

  // Set the mixing policy before opening the output on browsers that support it.
  private open() {
    const Engine =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Engine) return
    try {
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
      if (session) session.type = 'ambient'
    } catch {
      // Some embedded browsers expose a read-only audio session.
    }
    try {
      this.context = new Engine()
    } catch {
      return
    }
  }

  // Unlock only on a foreground gesture, after applying the user's settings.
  interact(settings: { music: boolean; sound: boolean }, paused: boolean, tap: boolean) {
    const { music, sound } = settings
    if (paused || document.hidden || (!music && !sound)) {
      this.release()
      return
    }
    if (!this.context && !music && !tap) return
    if (!this.context || this.context.state === 'closed') this.open()
    if (!this.context) return
    this.effects = sound
    if (!sound) {
      for (const clip of this.voices.keys()) if (clip !== 'music') this.stop(clip)
    }
    if (!music) this.stop('music')
    else if (!this.voices.has('music')) this.play('music')
    if (tap && sound) this.effect('tap')
    else if (this.voices.size) this.resume()
    else this.suspend()
  }

  effect(clip: Effect) {
    if (!this.context || !this.effects || document.hidden) return
    this.resume()
    this.stop(clip)
    this.play(clip)
  }

  private resume() {
    const ctx = this.context
    if (ctx && (this.idle || ctx.state === 'suspended')) {
      this.idle = false
      void ctx.resume().catch(() => {})
    }
  }

  private suspend() {
    if (!this.context || this.idle || this.voices.size) return
    this.idle = true
    void this.context.suspend().catch(() => {})
  }

  private play(clip: Clip) {
    const ctx = this.context!
    const voice: Voice = { request: new AbortController() }
    this.voices.set(clip, voice)
    const done = () => {
      if (this.voices.get(clip) !== voice) return
      this.voices.delete(clip)
      this.suspend()
    }
    const start = async () => {
      let buffer = this.buffers.get(clip)
      if (!buffer) {
        const response = await fetch('/' + clip + '.mp3', {
          signal: voice.request.signal,
          priority: clip === 'music' ? 'low' : 'auto',
        })
        if (!response.ok) throw Error(response.statusText)
        buffer = await ctx.decodeAudioData(await response.arrayBuffer())
        // Decoding can finish after a mute, page hide, or a replacement effect.
        if (voice.request.signal.aborted) return
        this.buffers.set(clip, buffer)
      }
      const gain = ctx.createGain()
      gain.gain.value = clip === 'music' ? 0.24 : clip === 'tap' ? 0.36 : 1
      gain.connect(ctx.destination)
      const source = (voice.source = ctx.createBufferSource())
      source.loop = clip === 'music'
      source.buffer = buffer
      source.onended = done
      source.connect(gain)
      const offset = source.loop ? this.offset % buffer.duration : 0
      voice.started = ctx.currentTime - offset
      source.start(0, offset)
    }
    void start().catch(done)
  }

  private stop(clip: Clip) {
    const voice = this.voices.get(clip)
    if (!voice) return
    this.voices.delete(clip)
    voice.request.abort()
    if (voice.source) {
      if (clip === 'music') this.offset = voice.source.context.currentTime - voice.started!
      voice.source.onended = null
      voice.source.stop()
      voice.source.disconnect()
    }
  }

  release(reset = false) {
    this.effects = false
    for (const clip of this.voices.keys()) this.stop(clip)
    if (this.context) void this.context.close().catch(() => {})
    this.context = undefined
    this.idle = false
    this.buffers.delete('music')
    if (reset) this.offset = 0
  }
}
