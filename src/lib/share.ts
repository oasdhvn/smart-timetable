import { toPng } from 'html-to-image'
import { downloadBlob } from './storage'

export async function exportNodeAsPng(node: HTMLElement, filename: string): Promise<void> {
  const dataUrl = await toPng(node, {
    pixelRatio: 2,
    cacheBust: true,
    backgroundColor: getComputedStyle(document.body).backgroundColor || '#ffffff',
  })
  const response = await fetch(dataUrl)
  const blob = await response.blob()
  downloadBlob(blob, filename)
}
