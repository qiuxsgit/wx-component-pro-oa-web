import { describe, expect, it } from 'vitest'
import { createAccessKey } from './accessKeys'

function b64(bytes: ArrayBuffer) { return btoa(String.fromCharCode(...new Uint8Array(bytes))) }

describe('一次性访问密钥', () => {
  it('用单次浏览器私钥与后端公钥派生同一个 AccessSecret', async () => {
    const peer = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
    const access_key = 'ak_example'
    let serverSecret = ''
    const result = await createAccessKey(async clientKey => {
      const publicKey = await crypto.subtle.importKey('raw', Uint8Array.from(atob(clientKey), c => c.charCodeAt(0)), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
      const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, peer.privateKey, 256)
      const material = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits'])
      const bytes = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode(access_key), info: new TextEncoder().encode('wxcp-access-secret-v1') }, material, 256)
      serverSecret = Buffer.from(bytes).toString('base64url')
      return { access_key, server_public_key: b64(await crypto.subtle.exportKey('raw', peer.publicKey)) }
    })
    expect(result).toEqual({ access_key, access_secret: serverSecret })
    expect(result.access_secret).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })
})
