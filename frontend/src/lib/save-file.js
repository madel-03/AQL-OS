// A message port is handed only to the app's main frame by the Android activity.
// The native picker chooses the destination. No path or general bridge is exposed.
let exportsPort
if (import.meta.env.LOCKEN_ANDROID) {
  window.addEventListener('message', event => {
    if (event.data === 'locken-export-ready' && !event.source && event.ports.length === 1 && !exportsPort) {
      exportsPort = event.ports[0]
    }
  })
}

function saveAndroid(blob, name) {
  const failed = new Error(document.documentElement.lang === 'en' ? 'Could not save this file.' : 'تعذّر حفظ الملف.')
  if (!exportsPort || exportsPort.onmessage || blob.size > 16 * 1024 * 1024) throw failed
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    const finish = error => {
      exportsPort.onmessage = null
      if (error) reject(error)
      else resolve()
    }
    exportsPort.onmessage = ({data}) => finish(data === 'error' ? failed : null)
    reader.onerror = () => finish(failed)
    reader.onload = () => exportsPort.postMessage(name.replace(/[\r\n]/g, '-') + '\n' + reader.result.split(',')[1])
    reader.readAsDataURL(blob)
  })
}

export function saveFile(blob, name) {
  if (import.meta.env.LOCKEN_ANDROID) return saveAndroid(blob, name)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
