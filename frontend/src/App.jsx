import { useEffect, useRef, useState } from 'react'
import { predict } from './api'

const MAX_CROP_SIDE = 1024
const MIN_CROP_SIDE = 224
const DISCLAIMER = 'Purwarupa penelitian, bukan diagnosis medis.'

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error('Foto tidak dapat diproses. Silakan coba lagi.')),
    'image/jpeg', 0.92,
  ))
}

function Info({ onBack }) {
  return (
    <main className="screen content-screen">
      <button className="btn quiet back" onClick={onBack}>← Kembali</button>
      <p className="eyebrow">TENTANG SKRINING</p>
      <h1>Informasi &amp; keterbatasan</h1>
      <p>Aplikasi ini adalah purwarupa penelitian untuk membantu skrining awal lesi kulit dari foto. Hasilnya tidak dapat memastikan ada atau tidaknya kanker.</p>
      <section className="panel">
        <h2>Jenis lesi yang dikenali</h2>
        <p>Model dirancang untuk enam kelas: ACK, BCC, MEL, NEV, SCC, dan SEK. ACK adalah lesi pra-kanker dan dilatih sebagai kelas bukan kanker.</p>
      </section>
      <section className="panel">
        <h2>Batas penggunaan</h2>
        <p>Kutil dan objek selain enam jenis lesi tersebut tidak dikenali. Hasil bisa salah, terutama bila foto buram, pencahayaan buruk, atau lesi tidak terbingkai dengan baik.</p>
        <p>Jika lesi berubah, gatal, berdarah, atau mengkhawatirkan, periksakan ke dokter apa pun hasil skriningnya.</p>
      </section>
      <p className="disclaimer">{DISCLAIMER}</p>
    </main>
  )
}

function Home({ onCamera, onUpload, onInfo, isMock, error }) {
  const fileRef = useRef(null)
  return (
    <main className="screen home-screen">
      <div className="brand-mark" aria-hidden="true">✳</div>
      <p className="eyebrow">SKRINING AWAL</p>
      <h1>Skrining Lesi Kulit</h1>
      <p className="lead">Ambil foto lesi untuk mendapat gambaran awal. Hasil ini tidak menggantikan pemeriksaan tenaga medis.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {isMock && <div className="simulation-banner" role="status"><span aria-hidden="true">ⓘ</span> Mode simulasi: hasil ini bukan keluaran model</div>}
      <div className="home-actions">
        <button className="btn primary" onClick={onCamera}><span aria-hidden="true">◎</span> Buka kamera</button>
        <button className="btn secondary" onClick={() => fileRef.current?.click()}>Pilih foto dari galeri</button>
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png" hidden onChange={(e) => {
        if (e.target.files?.[0]) onUpload(e.target.files[0])
        e.target.value = ''
      }} />
      <p className="disclaimer">{DISCLAIMER}</p>
      <button className="text-button" onClick={onInfo}>Tentang aplikasi dan keterbatasan</button>
    </main>
  )
}

function cameraErrorMessage(error) {
  if (!window.isSecureContext) return 'Kamera memerlukan koneksi aman (HTTPS). Buka aplikasi melalui HTTPS.'
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') return 'Izin kamera ditolak. Izinkan akses kamera di pengaturan browser, atau pilih foto dari galeri.'
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') return 'Kamera tidak ditemukan pada perangkat ini. Pilih foto dari galeri.'
  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') return 'Kamera sedang digunakan aplikasi lain atau tidak dapat dimulai. Tutup aplikasi kamera lain lalu coba lagi.'
  if (error?.name === 'OverconstrainedError') return 'Kamera tidak mendukung pengaturan yang diminta. Coba lagi atau pilih foto dari galeri.'
  if (error?.name === 'NotSupportedError') return 'Browser ini tidak mendukung kamera. Gunakan browser terbaru atau pilih foto dari galeri.'
  return 'Kamera tidak dapat diakses. Periksa izin browser atau pilih foto dari galeri.'
}

function Camera({ onCapture, onBack, onUpload }) {
  const videoRef = useRef(null)
  const boxRef = useRef(null)
  const fileRef = useRef(null)
  const streamRef = useRef(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [cameras, setCameras] = useState([])
  const [cameraId, setCameraId] = useState('')
  const [torchSupported, setTorchSupported] = useState(false)
  const [torch, setTorch] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(!window.isSecureContext
          ? 'Kamera memerlukan koneksi aman (HTTPS). Buka aplikasi melalui HTTPS.'
          : 'Browser ini tidak mendukung akses kamera. Gunakan browser terbaru atau pilih foto dari galeri.')
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: cameraId ? { deviceId: { exact: cameraId } } : { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (cancelled) { stream.getTracks().forEach((track) => track.stop()); return }
        streamRef.current = stream
        videoRef.current.srcObject = stream
        const track = stream.getVideoTracks()[0]
        const capabilities = track.getCapabilities?.() || {}
        setTorchSupported(Boolean(capabilities.torch))
        setError('')
        const devices = await navigator.mediaDevices.enumerateDevices()
        if (!cancelled) setCameras(devices.filter((device) => device.kind === 'videoinput'))
      } catch (reason) {
        if (!cancelled) setError(cameraErrorMessage(reason))
      }
    }
    start()
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [cameraId])

  async function shoot() {
    if (busy) return
    const video = videoRef.current
    const box = boxRef.current?.getBoundingClientRect()
    const area = video?.getBoundingClientRect()
    if (!video?.videoWidth || !box || !area || !area.width || !area.height) {
      setError('Kamera belum siap. Tunggu sebentar, lalu coba lagi.')
      return
    }
    setBusy(true)
    try {
      // object-fit: cover scales uniformly and crops the centered overflow. Map the
      // visible square back to native video pixels; no screen capture or UI overlay.
      const scale = Math.max(area.width / video.videoWidth, area.height / video.videoHeight)
      const offsetX = (video.videoWidth * scale - area.width) / 2
      const offsetY = (video.videoHeight * scale - area.height) / 2
      const sourceX = (box.left - area.left + offsetX) / scale
      const sourceY = (box.top - area.top + offsetY) / scale
      const sourceSide = box.width / scale
      const right = sourceX + sourceSide
      const bottom = sourceY + sourceSide
      if (sourceSide < MIN_CROP_SIDE) {
        setError('Resolusi potongan terlalu rendah (kurang dari 224 piksel). Dekatkan kamera dan foto ulang.')
        return
      }
      if (sourceX < 0 || sourceY < 0 || right > video.videoWidth + 0.5 || bottom > video.videoHeight + 0.5) {
        setError('Kotak bidik berada di luar area kamera. Atur ulang posisi lalu coba lagi.')
        return
      }
      const side = Math.min(Math.floor(sourceSide), MAX_CROP_SIDE)
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = side
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Foto tidak dapat diproses. Silakan coba lagi.')
      context.drawImage(video, sourceX, sourceY, sourceSide, sourceSide, 0, 0, side, side)
      onCapture(await canvasToBlob(canvas))
    } catch (reason) {
      setError(reason.message || 'Foto tidak dapat diproses. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0]
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch }] })
      setTorch(!torch)
    } catch { setTorchSupported(false) }
  }

  return (
    <main className="screen camera-screen">
      <header className="camera-header"><button className="icon-button" onClick={onBack} aria-label="Kembali">←</button><span>Ambil foto lesi</span><span className="header-spacer" /></header>
      <div className="viewfinder">
        <video ref={videoRef} autoPlay playsInline muted aria-label="Pratinjau kamera" />
        {!error && <div className="mask" aria-hidden="true"><div ref={boxRef} className="box" /></div>}
        {error && <div className="cam-error" role="alert"><span className="status-icon" aria-hidden="true">!</span><p>{error}</p><button className="btn secondary" onClick={() => fileRef.current?.click()}>Pilih foto dari galeri</button></div>}
      </div>
      <p className="aim-copy">Letakkan lesi di dalam kotak</p>
      <ul className="tips"><li>Dekatkan kamera dan tunggu fokus</li><li>Pastikan cahaya cukup, hindari pantulan</li><li>Singkirkan rambut yang menutupi lesi</li></ul>
      <div className="camera-controls">
        <button className="icon-button" onClick={() => fileRef.current?.click()} aria-label="Pilih foto dari galeri">▧</button>
        <button className="shutter" onClick={shoot} aria-label="Ambil foto" disabled={!!error || busy}><span /></button>
        <div className="optional-controls">
          {cameras.length > 1 && <button className="icon-button" onClick={() => {
            const idx = cameras.findIndex((camera) => camera.deviceId === cameraId)
            setCameraId(cameras[(idx + 1) % cameras.length].deviceId)
            streamRef.current?.getTracks().forEach((track) => track.stop())
          }} aria-label="Ganti kamera">⟳</button>}
          {torchSupported && <button className={`icon-button ${torch ? 'selected' : ''}`} onClick={toggleTorch} aria-label={torch ? 'Matikan lampu' : 'Nyalakan lampu'}>ϟ</button>}
        </div>
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png" hidden onChange={(e) => {
        if (e.target.files?.[0]) onUpload(e.target.files[0])
        e.target.value = ''
      }} />
    </main>
  )
}

function Preview({ url, loading, error, isMock, onRetake, onAnalyze }) {
  return (
    <main className="screen content-screen">
      <button className="btn quiet back" onClick={onRetake} disabled={loading}>← Foto ulang</button>
      <p className="eyebrow">LANGKAH 2 DARI 3</p>
      <h1>Periksa potongan foto</h1>
      <img className="thumb" src={url} alt="Potongan persegi yang akan dianalisis" />
      <p className="note">Analisis hanya menggunakan bagian foto di dalam kotak bidik.</p>
      {isMock && <div className="simulation-banner" role="status"><span aria-hidden="true">ⓘ</span> Mode simulasi: hasil ini bukan keluaran model</div>}
      {error && <p className="error" role="alert">Gagal menganalisis: {error}</p>}
      <div className="stack-actions">
        <button className="btn primary" onClick={onAnalyze} disabled={loading}>{loading ? <><span className="spinner" aria-hidden="true" /> Menganalisis…</> : error ? 'Coba lagi' : 'Analisis foto'}</button>
        <button className="btn secondary" onClick={onRetake} disabled={loading}>Foto ulang</button>
      </div>
      <p className="disclaimer">{DISCLAIMER}</p>
    </main>
  )
}

function Result({ url, result, isMock, onReset }) {
  const flagged = result.label === 'terindikasi'
  return (
    <main className="screen content-screen result-screen">
      <p className="eyebrow">HASIL SKRINING</p>
      <img className="thumb result-thumb" src={url} alt="Foto lesi yang dianalisis" />
      {isMock && <div className="simulation-banner" role="status"><span aria-hidden="true">ⓘ</span> Mode simulasi: hasil ini bukan keluaran model</div>}
      <section className={`verdict ${flagged ? 'warn' : 'ok'}`} aria-live="polite">
        <span className="verdict-icon" aria-hidden="true">{flagged ? '!' : '✓'}</span>
        <div><h1>{flagged ? 'Terindikasi kanker' : 'Tidak terindikasi kanker'}</h1>
          <p>{flagged
            ? 'Segera konsultasikan hasil ini kepada dokter atau tenaga kesehatan.'
            : 'Hasil negatif bukan jaminan aman. Periksa ke dokter bila lesi berubah, gatal, berdarah, atau mengkhawatirkan.'}</p></div>
      </section>
      <p className="disclaimer">{DISCLAIMER}</p>
      <button className="btn primary" onClick={onReset}>Foto lagi</button>
    </main>
  )
}

export default function App() {
  const [step, setStep] = useState('home')
  const [blob, setBlob] = useState(null)
  const [url, setUrl] = useState('')
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  function setImage(imageBlob) {
    if (!imageBlob) { setError('Foto tidak dapat diproses. Silakan coba lagi.'); return }
    const nextUrl = URL.createObjectURL(imageBlob)
    setUrl((oldUrl) => { if (oldUrl) URL.revokeObjectURL(oldUrl); return nextUrl })
    setBlob(imageBlob)
    setResult(null)
    setError('')
    setStep('preview')
  }

  async function handleUpload(file) {
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setError('Pilih berkas JPEG atau PNG.')
      setStep('home')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Berkas melebihi batas 5 MB. Pilih foto yang lebih kecil.')
      setStep('home')
      return
    }
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      const side = Math.min(bitmap.width, bitmap.height)
      if (side < MIN_CROP_SIDE) throw new Error('Resolusi foto terlalu rendah (kurang dari 224 piksel). Pilih foto resolusi lebih tinggi.')
      const cropSide = Math.min(side, MAX_CROP_SIDE)
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = cropSide
      const context = canvas.getContext('2d')
      context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, cropSide, cropSide)
      bitmap.close?.()
      setImage(await canvasToBlob(canvas))
    } catch (reason) {
      setError(reason.message || 'Berkas tidak dapat dibaca sebagai gambar.')
      setStep('home')
    }
  }

  async function analyze() {
    if (loading || !blob) return
    setLoading(true)
    setError('')
    try {
      setResult(await predict(blob))
      setStep('result')
    } catch (reason) { setError(reason.message || 'Terjadi kesalahan. Periksa koneksi lalu coba lagi.') }
    finally { setLoading(false) }
  }

  if (step === 'info') return <Info onBack={() => setStep('home')} />
  if (step === 'camera') return <Camera onCapture={setImage} onUpload={handleUpload} onBack={() => setStep('home')} />
  if (step === 'preview') return <Preview url={url} loading={loading} error={error} isMock={!!result?.is_mock || !import.meta.env.VITE_API_URL} onRetake={() => { setError(''); setStep('home') }} onAnalyze={analyze} />
  if (step === 'result') return <Result url={url} result={result} isMock={!!result?.is_mock} onReset={() => { setStep('home'); setBlob(null); setResult(null) }} />
  return <Home onCamera={() => { setError(''); setStep('camera') }} onUpload={handleUpload} onInfo={() => setStep('info')} isMock={!import.meta.env.VITE_API_URL} error={error} />
}
