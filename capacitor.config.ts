import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.manyitai.mobile',
  appName: '漫译台',
  webDir: 'dist',
  android: {
    backgroundColor: '#f8f6f2',
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'LIGHT',
      backgroundColor: '#f8f6f2',
    },
  },
}

export default config
