const jsonRequest = async (path, options = {}) => {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  })
  const body = await response.json()
  if (!response.ok) {
    const error = new Error(body.error || '请求失败')
    error.status = response.status
    error.revision = body.revision
    throw error
  }
  return body
}

export async function getUser() {
  try { return (await jsonRequest('/api/auth/me')).user } catch (error) {
    if (error.status === 401) return null
    throw error
  }
}

export async function login(email, password) {
  return (await jsonRequest('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })).user
}

export async function signup(email, password) {
  return (await jsonRequest('/api/auth/register', { method: 'POST', body: JSON.stringify({ email, password }) })).user
}

export async function logout() {
  await jsonRequest('/api/auth/logout', { method: 'POST', body: '{}' })
}

export async function handleAuthCallback() { return null }

export async function readCloud() {
  return jsonRequest('/api/sync')
}

export async function writeCloud(snapshot, revision) {
  const json = JSON.stringify(snapshot)
  const bytes = new TextEncoder().encode(json)
  let payload = { snapshot, revision }

  if (typeof CompressionStream === 'function') {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
    let binary = ''
    for (let offset = 0; offset < compressed.length; offset += 0x8000) {
      binary += String.fromCharCode(...compressed.subarray(offset, offset + 0x8000))
    }
    payload = { encoding: 'gzip-base64', data: btoa(binary), revision }
  }

  return jsonRequest('/api/sync', {
    method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}
