// Downscale an image File in the browser before sending it for query-by-image.
//
// Why: query-by-image goes frontend -> GCP -> AWS Lambda (synchronous invoke),
// whose request payload is hard-capped at 6 MB. base64 inflates the body ~33%,
// so a photo larger than ~4.5 MB makes the GCP->Lambda hop 413 (rubric 2.2.3
// "API successfully accepts a file"). Species detection does not need full
// resolution, so we shrink to `maxDim` and re-encode JPEG. The canvas uses
// high-quality (LANCZOS-like) resampling. The GCP backend repeats this shrink
// as a safety net for non-UI callers; doing it here also saves upload bandwidth.
export async function downscaleImage(file, maxDim = 1600, quality = 0.85) {
  if (!file || !file.type || !file.type.startsWith('image/')) return file

  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return file // undecodable here (e.g. HEIC in some browsers) — let backend try
  }

  const { width, height } = bitmap
  const scale = Math.min(1, maxDim / Math.max(width, height))
  // Leave small images untouched (no needless re-encode), but still re-encode a
  // small-dimension yet heavy file so it can't slip past the 6 MB limit.
  if (scale === 1 && file.size <= 4 * 1024 * 1024) {
    bitmap.close?.()
    return file
  }

  const w = Math.round(width * scale)
  const h = Math.round(height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high' // browser's high-quality (~LANCZOS) downscale
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close?.()

  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality)
  )
  if (!blob) return file
  const name = file.name ? file.name.replace(/\.[^.]+$/, '.jpg') : 'query.jpg'
  return new File([blob], name, { type: 'image/jpeg' })
}
