import { Capacitor, registerPlugin } from '@capacitor/core'
import { mobileDb } from '../data/database'

interface SecureStoragePlugin {
  getKey(): Promise<{ value: string }>
  setKey(options: { value: string }): Promise<void>
}

const SecureStorage = registerPlugin<SecureStoragePlugin>('SecureStorage')

export async function loadSecureApiKey(): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    return (await SecureStorage.getKey()).value
  }
  return (await mobileDb.settings.get('apiKey'))?.value ?? ''
}

export async function saveSecureApiKey(value: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await SecureStorage.setKey({ value })
    return
  }
  await mobileDb.settings.put({ key: 'apiKey', value })
}
