const API_URL = import.meta.env.VITE_API_URL?.trim()
const TIMEOUT_MS = 30000

export async function predict(blob) {
  if (!API_URL) {
    throw new Error('Backend prediksi belum dikonfigurasi. Isi VITE_API_URL lalu muat ulang aplikasi.')
  }

  const body = new FormData()
  body.append('image', blob, 'lesion.jpg')
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), TIMEOUT_MS)
  let response
  try {
    response = await fetch(API_URL, { method: 'POST', body, signal: controller.signal })
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Waktu tunggu habis. Periksa koneksi atau status server, lalu coba lagi.')
    throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet atau coba lagi nanti.')
  } finally {
    window.clearTimeout(timeout)
  }
  let data
  try { data = await response.json() } catch { throw new Error('Server mengirim respons yang tidak dapat dibaca.') }
  if (!response.ok) throw new Error(data.error || `Server mengalami kesalahan (HTTP ${response.status}).`)
  if (!['terindikasi', 'tidak_terindikasi'].includes(data.label)) throw new Error('Format hasil dari server tidak valid.')
  return data
}
