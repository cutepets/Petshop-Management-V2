import { SapoService } from './sapo.service.js'

describe('SapoService runtime connection config', () => {
  beforeEach(() => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ products: [] }),
    })) as any
  })

  it('uses the active Sapo external connection before env defaults', async () => {
    const config = {
      get: jest.fn((key: string, fallback?: unknown) => {
        const values: Record<string, unknown> = {
          SAPO_DOMAIN: 'env-store.mysapogo.com',
          SAPO_ACCESS_TOKEN: 'env-token',
        }
        return values[key] ?? fallback
      }),
    }
    const db = {
      externalConnection: {
        findFirst: jest.fn(async () => ({
          tenantDomain: 'https://cutepets-pk.mysapogo.com',
          accessTokenEnc: 'connection-token',
        })),
      },
    }
    const service = new SapoService(config as any, db as any)

    await service.listProducts()

    expect(global.fetch).toHaveBeenCalledWith('https://cutepets-pk.mysapogo.com/admin/products.json', {
      headers: {
        'X-Sapo-Access-Token': 'connection-token',
        Accept: 'application/json',
      },
    })
  })
})
