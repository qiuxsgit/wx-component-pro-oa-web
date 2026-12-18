export type Credentials = { access_key: string; access_secret: string }
type PublicResponse = { access_key: string; server_public_key: string }

function base64(bytes: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
}

export async function createAccessKey(issue: (publicKey: string) => Promise<PublicResponse>): Promise<Credentials> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error('请通过 HTTPS 打开工作台并使用支持 Web Crypto 的浏览器。')
  const curve = { name: 'ECDH', namedCurve: 'P-256' }
  const client = await subtle.generateKey(curve, false, ['deriveBits'])
  const { access_key, server_public_key } = await issue(base64(await subtle.exportKey('raw', client.publicKey)))
  try {
    const peer = await subtle.importKey('raw', Uint8Array.from(atob(server_public_key), c => c.charCodeAt(0)), curve, false, [])
    const shared = await subtle.deriveBits({ name: 'ECDH', public: peer }, client.privateKey, 256)
    const material = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits'])
    const utf8 = new TextEncoder()
    const secret = await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: utf8.encode(access_key), info: utf8.encode('wxcp-access-secret-v1') }, material, 256)
    return { access_key, access_secret: base64(secret).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') }
  } catch {
    throw new Error('密钥已创建，但浏览器未能生成 AccessSecret。请刷新列表，吊销该密钥后重新创建。')
  }
}
