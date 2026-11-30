import type { Plugin } from 'vite'

const appId = 'dev.paolini.hilt'

export function appLinks(env: Record<string, string | undefined>): Plugin {
  const fingerprints = (env.HILT_ANDROID_APP_LINK_FINGERPRINTS?.trim() || '')
    .split(',')
    .map((fingerprint) => fingerprint.trim().toUpperCase())
    .filter(Boolean)
  const iosAppId = env.HILT_IOS_APP_LINK_APP_ID?.trim()

  if (
    fingerprints.some(
      (fingerprint) => !/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(fingerprint),
    )
  ) {
    throw new Error('Use SHA-256 signing fingerprints for Android app links.')
  }
  if (iosAppId && !/^[A-Z0-9]{10}\.dev\.paolini\.hilt$/.test(iosAppId)) {
    throw new Error('Use the signed iOS application identifier for app links.')
  }

  return {
    name: 'hilt-app-links',
    generateBundle() {
      if (fingerprints.length) {
        const association = [
          {
            relation: ['delegate_permission/common.handle_all_urls'],
            target: {
              namespace: 'android_app',
              package_name: appId,
              sha256_cert_fingerprints: [...new Set(fingerprints)],
            },
          },
        ]
        this.emitFile({
          type: 'asset',
          fileName: '.well-known/assetlinks.json',
          source: JSON.stringify(association, null, 2) + '\n',
        })
      }

      if (iosAppId) {
        const association = {
          applinks: {
            details: [
              {
                appIDs: [iosAppId],
                components: [
                  { '/': '/' },
                  { '/': '/scan' },
                  { '/': '/organizations/*' },
                ],
              },
            ],
          },
        }
        this.emitFile({
          type: 'asset',
          fileName: '.well-known/apple-app-site-association',
          source: JSON.stringify(association, null, 2) + '\n',
        })
      }
    },
  }
}
