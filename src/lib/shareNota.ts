import { toPng } from 'html-to-image'
import { NOTA_BACKGROUND } from '@/components/Nota'

// The WhatsApp message that goes with the receipt picture.
export function notaCaption(name: string, kind: 'treatment' | 'paket') {
  const line = kind === 'treatment'
    ? 'Berikut kami kirimkan nota pembayaran untuk treatment hari ini ya, Kak.'
    : 'Berikut kami kirimkan nota pembayaran untuk pembelian paket ya, Kak.'
  const greeting = name.trim() ? `Hi, Kak ${name.trim()}!` : 'Hi, Kak!'
  return `${greeting} 🤍\n\nThank you for visiting Loome!\n\n${line}\n\nThank you for trusting Loome. See you on your next visit! ✨`
}

// Turns the receipt on screen into a PNG and opens the phone's share sheet
// (WhatsApp etc.); on a computer it downloads the picture instead.
export async function shareNota(nodeId: string, fileName: string, title: string, text: string) {
  const node = document.getElementById(nodeId)
  if (!node) return
  try {
    await document.fonts.ready
    const opts = { backgroundColor: NOTA_BACKGROUND, pixelRatio: 3, cacheBust: true }
    // Safari often leaves out the logo and fonts on the first capture, so take
    // a throwaway one first.
    await toPng(node, opts)
    const dataUrl = await toPng(node, opts)
    const blob = await (await fetch(dataUrl)).blob()
    const file = new File([blob], fileName, { type: 'image/png' })

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title, text })
    } else {
      const link = document.createElement('a')
      link.download = fileName
      link.href = dataUrl
      link.click()
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return
    alert('Gagal mengirim nota: ' + (err instanceof Error ? err.message : String(err)))
  }
}
